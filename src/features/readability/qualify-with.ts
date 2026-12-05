import * as vscode from 'vscode';
import type { OffsetSpan, WithDiagnostic } from '../../core/readability/with-fixes';
import { planWithFixes, withKindOf } from '../../core/readability/with-fixes';
import type { WithQuickFixes } from '../al-language/al-quick-fixes';

export type WithRequest =
  | {
      readonly target: 'routine' | 'object';
      readonly document: vscode.TextDocument;
      /** The span in the current text; it moves while the code changes. */
      readonly span: () => OffsetSpan | undefined;
    }
  | {
      readonly target: 'project';
      /** `fsPath` of every AL file of the project. */
      readonly files: ReadonlySet<string>;
    };

export interface WithResult {
  /** Quick fixes that changed something. */
  readonly fixes: number;
  readonly documents: ReadonlyArray<vscode.TextDocument>;
}

export interface DiagnosticsTiming {
  /** How long to wait for AL Language to report the diagnostics of the changed code. */
  readonly timeoutMs: number;
  readonly quietMs: number;
}

/** Measured with AL 18.1: diagnostics follow an edit within one to two seconds. */
const TIMING: DiagnosticsTiming = { timeoutMs: 5000, quietMs: 300 };
const MAX_ROUNDS = 5;
/** Rounds in which AL Language offered nothing, before giving up. */
const MAX_RETRIES = 2;
/** Lines are shorter than this, so `line * LINE + character` sorts like an offset. */
const LINE = 2 ** 20;

/** Runs the `with` quick fixes of AL Language in rounds, see qualify-with.md. */
export async function qualifyWith(
  quickFixes: WithQuickFixes,
  request: WithRequest,
  token: vscode.CancellationToken,
  timing = TIMING,
): Promise<WithResult> {
  let fixes = 0;
  const documents = new Map<string, vscode.TextDocument>();
  let rounds = 0;
  let retries = 0;
  while (rounds < MAX_ROUNDS && !isCancelled(token)) {
    const round = await runRound(quickFixes, request, token);
    fixes += round.fixes;
    for (const document of round.changed) {
      documents.set(document.uri.toString(), document);
    }
    if (round.planned.length === 0) {
      break;
    }
    if (round.changed.length > 0) {
      rounds++;
      await diagnosticsOf(
        round.changed.map(({ uri }) => uri),
        timing,
      );
    } else if (retries < MAX_RETRIES) {
      // Right after a build AL Language may not offer the quick fixes yet (seen in CI).
      retries++;
      await diagnosticsOf(round.planned, timing);
    } else {
      break;
    }
  }
  return { fixes, documents: [...documents.values()] };
}

interface Round {
  /** Files of the planned fixes. */
  readonly planned: ReadonlyArray<vscode.Uri>;
  readonly changed: ReadonlyArray<vscode.TextDocument>;
  readonly fixes: number;
}

async function runRound(
  quickFixes: WithQuickFixes,
  request: WithRequest,
  token: vscode.CancellationToken,
): Promise<Round> {
  const { found, byKey } = withDiagnostics(request);
  const span = request.target === 'project' ? undefined : request.span();
  const planned = planWithFixes(found, request.target, span);
  const changed = new Map<string, vscode.TextDocument>();
  let fixes = 0;
  for (const fix of planned) {
    const diagnostic = byKey.get(keyOf(fix.file, fix.start));
    if (diagnostic === undefined || isCancelled(token)) {
      continue;
    }
    const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(fix.file));
    const isTarget = (other: vscode.TextDocument): boolean => isRequested(request, other);
    const touched = await quickFixes.run(document, diagnostic, fix.scope, isTarget, token);
    fixes += touched.length > 0 ? 1 : 0;
    for (const each of touched) {
      changed.set(each.uri.toString(), each);
    }
    // A fix of a whole object or project moved every other place; the rest were candidates.
    if (fix.scope !== 'one' && touched.length > 0) {
      break;
    }
  }
  const files = [...new Set(planned.map(({ file }) => file))].map((file) => vscode.Uri.parse(file));
  return { planned: files, changed: [...changed.values()], fixes };
}

/** Whether AL Language reports a `with` that the request would qualify. */
export function hasWithToQualify(request: WithRequest): boolean {
  const span = request.target === 'project' ? undefined : request.span();
  return planWithFixes(withDiagnostics(request).found, request.target, span).length > 0;
}

/** The documents that the quick fixes of the request may change. */
function isRequested(request: WithRequest, document: vscode.TextDocument): boolean {
  if (document.uri.scheme !== 'file' || document.languageId !== 'al') {
    return false;
  }
  return request.target === 'project'
    ? request.files.has(document.uri.fsPath)
    : document.uri.toString() === request.document.uri.toString();
}

/** A function, so that the check is not narrowed away inside a loop. */
function isCancelled(token: vscode.CancellationToken): boolean {
  return token.isCancellationRequested;
}

interface FoundDiagnostics {
  readonly found: ReadonlyArray<WithDiagnostic>;
  readonly byKey: ReadonlyMap<string, vscode.Diagnostic>;
}

function withDiagnostics(request: WithRequest): FoundDiagnostics {
  const found: WithDiagnostic[] = [];
  const byKey = new Map<string, vscode.Diagnostic>();
  const add = (uri: vscode.Uri, diagnostic: vscode.Diagnostic, start: number): void => {
    const code = codeOf(diagnostic);
    if (withKindOf(code) !== undefined) {
      found.push({ file: uri.toString(), code, start });
      byKey.set(keyOf(uri.toString(), start), diagnostic);
    }
  };
  if (request.target === 'project') {
    for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
      if (request.files.has(uri.fsPath)) {
        // Files that are not open have no text here; the position sorts like an offset.
        diagnostics.forEach((d) => {
          add(uri, d, d.range.start.line * LINE + d.range.start.character);
        });
      }
    }
  } else {
    const { document } = request;
    for (const diagnostic of vscode.languages.getDiagnostics(document.uri)) {
      add(document.uri, diagnostic, document.offsetAt(diagnostic.range.start));
    }
  }
  return { found, byKey };
}

function codeOf({ code }: vscode.Diagnostic): string {
  return String(typeof code === 'object' ? code.value : (code ?? ''));
}

function keyOf(file: string, start: number): string {
  return `${String(start)}:${file}`;
}

/** Waits until AL Language reported new diagnostics for the changed files, or for the timeout. */
async function diagnosticsOf(
  uris: ReadonlyArray<vscode.Uri>,
  { timeoutMs, quietMs }: DiagnosticsTiming,
): Promise<void> {
  const watched = new Set(uris.map((uri) => uri.toString()));
  let subscription: vscode.Disposable | undefined;
  let timer: NodeJS.Timeout | undefined;
  try {
    await new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
      subscription = vscode.languages.onDidChangeDiagnostics((event) => {
        if (event.uris.some((uri) => watched.has(uri.toString()))) {
          clearTimeout(timer);
          timer = setTimeout(resolve, quietMs);
        }
      });
    });
  } finally {
    clearTimeout(timer);
    subscription?.dispose();
  }
}
