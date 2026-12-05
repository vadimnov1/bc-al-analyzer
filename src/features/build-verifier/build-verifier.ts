import * as vscode from 'vscode';
import type { CompilerError } from '../../core/verification/new-errors';
import { findNewErrors } from '../../core/verification/new-errors';
import { readText } from '../al-project';
import type { AlCompiler, BuildResult } from './al-compiler';

export type VerifiedChange =
  /** Nothing was changed. */
  | { readonly kind: 'unchanged' | 'busy' | 'timedOut' | 'cancelled' }
  | { readonly kind: 'ok'; readonly undo: Undo }
  /** The list can be empty when the compiler did not report what broke in time. */
  | {
      readonly kind: 'newErrors';
      readonly errors: ReadonlyArray<CompilerError>;
      readonly undo: Undo;
    }
  | {
      readonly kind: 'couldNotVerify';
      readonly reason: 'compilerUnavailable' | 'brokenBefore' | 'stopped';
      readonly undo: Undo;
    };

/** Returns false when a changed document was edited since, so that undoing would lose that edit. */
export type Undo = () => Promise<boolean>;

/**
 * Changes the code and returns the documents it changed: none when it changed nothing. It may change
 * other files of the project, too; they are saved, built and undone with the document of the editor
 * (ADR 0006). It may take a while (quick fixes, a preview), so what it changed is reported by it, not
 * observed: the user may edit other files meanwhile. It plans every edit from the current text.
 */
export type Change = (editor: vscode.TextEditor) => Promise<ReadonlyArray<vscode.TextDocument>>;

export interface ErrorTiming {
  /** The list counts as complete when it did not change for this long. */
  readonly settledMs: number;
  readonly timeoutMs: number;
  /** How long the compiler needs to notice that another file was saved. */
  readonly otherFilesMs: number;
}

/** Measured: diagnostics arrive one to two seconds after a build (ADR 0004). */
const ERROR_TIMING: ErrorTiming = { settledMs: 2500, timeoutMs: 15_000, otherFilesMs: 3000 };
const POLL_MS = 100;

/**
 * Every command that changes AL code runs its change through here: build, change, build again.
 * See ADR 0004.
 */
export class BuildVerifier {
  private isBusy = false;

  constructor(
    private readonly compiler: AlCompiler,
    private readonly timing = ERROR_TIMING,
  ) {}

  /** `change` runs after the first build, because saving for it may format the document. */
  async run(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
    change: Change,
  ): Promise<VerifiedChange> {
    if (this.isBusy) {
      return { kind: 'busy' };
    }
    this.isBusy = true;
    try {
      return await this.verify(document, token, change);
    } finally {
      this.isBusy = false;
    }
  }

  private async verify(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
    change: Change,
  ): Promise<VerifiedChange> {
    await this.saveOtherFiles(document);
    const before = await this.build(document, token);
    if (before === 'timedOut' || before === 'cancelled') {
      return { kind: before };
    }
    const errorsBefore = before === 'failed' ? await this.settledErrors() : [];
    if (token.isCancellationRequested) {
      return { kind: 'cancelled' };
    }
    // The saved text is the text before the change of another file, so what the user typed during
    // the build is saved, too.
    await this.saveOtherFiles(document);
    const editor = await vscode.window.showTextDocument(document);
    const textBefore = document.getText();
    const changed = await change(editor);
    if (changed.length === 0) {
      return { kind: 'unchanged' };
    }
    const others = await otherChanges(document, changed);
    const undo = createUndo({ document, before: textBefore, after: document.getText() }, others);
    if (others.length > 0) {
      await saveInBackground(others.map((other) => other.document));
      await new Promise((resolve) => setTimeout(resolve, this.timing.otherFilesMs));
    }
    await saveWithoutFormatting(document);
    const after = await this.build(document, token);
    if (after === 'succeeded') {
      return { kind: 'ok', undo };
    }
    if (after === 'timedOut' || after === 'cancelled') {
      return { kind: 'couldNotVerify', reason: 'stopped', undo };
    }
    if (before === 'unavailable' || after === 'unavailable') {
      return { kind: 'couldNotVerify', reason: 'compilerUnavailable', undo };
    }
    const errors = findNewErrors(errorsBefore, await this.settledErrors());
    if (before === 'failed' && errors.length === 0) {
      return { kind: 'couldNotVerify', reason: 'brokenBefore', undo };
    }
    return { kind: 'newErrors', errors, undo };
  }

  /** AL Language builds the project of the active editor. */
  private async build(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
  ): Promise<BuildResult> {
    await vscode.window.showTextDocument(document);
    return this.compiler.build(document, token);
  }

  private async saveOtherFiles(document: vscode.TextDocument): Promise<void> {
    const hasUnsaved = vscode.workspace.textDocuments.some(
      (other) => other !== document && other.isDirty && other.uri.scheme === 'file',
    );
    if (hasUnsaved) {
      await vscode.workspace.saveAll(false);
      await new Promise((resolve) => setTimeout(resolve, this.timing.otherFilesMs));
    }
  }

  private async settledErrors(): Promise<ReadonlyArray<CompilerError>> {
    const deadline = Date.now() + this.timing.timeoutMs;
    let errors = this.compiler.errors();
    let unchangedSince = Date.now();
    while (Date.now() - unchangedSince < this.timing.settledMs && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      const current = this.compiler.errors();
      if (JSON.stringify(current) !== JSON.stringify(errors)) {
        errors = current;
        unchangedSince = Date.now();
      }
    }
    return errors;
  }
}

/** The build would save and format the whole file, as an undo step of its own. */
export async function saveWithoutFormatting(
  document: vscode.TextDocument,
  options?: vscode.TextDocumentShowOptions,
): Promise<void> {
  if (document.isDirty && document.uri.scheme === 'file') {
    await vscode.window.showTextDocument(document, options);
    await vscode.commands.executeCommand('workbench.action.files.saveWithoutFormatting');
  }
}

interface Changed {
  readonly document: vscode.TextDocument;
  readonly before: string;
  readonly after: string;
}

/**
 * Undoes every changed document at once, or nothing. The change was saved, so the undo is saved, too.
 */
function createUndo(main: Changed, others: ReadonlyArray<Changed>): Undo {
  return async () => {
    try {
      return await undoAll(main, others);
    } catch {
      // For example a changed file was deleted or renamed since.
      return false;
    }
  };
}

async function undoAll(main: Changed, others: ReadonlyArray<Changed>): Promise<boolean> {
  const isMainChanged = main.before !== main.after;
  if (isMainChanged && (main.document.isClosed || main.document.getText() !== main.after)) {
    return false;
  }
  // A document opened in the background may have been closed since; its file is what counts.
  const current = await Promise.all(
    others.map(({ document }) => vscode.workspace.openTextDocument(document.uri)),
  );
  if (current.some((document, index) => document.getText() !== others[index]?.after)) {
    return false;
  }
  const edit = new vscode.WorkspaceEdit();
  const restored = [
    { ...main },
    ...others.map((other, index) => ({ ...other, document: current[index] ?? other.document })),
  ];
  for (const { document, before, after } of restored) {
    if (before !== after) {
      const end = document.positionAt(after.length);
      edit.replace(document.uri, new vscode.Range(new vscode.Position(0, 0), end), before);
    }
  }
  if (!(await vscode.workspace.applyEdit(edit))) {
    return false;
  }
  await saveInBackground(current);
  if (!main.document.isClosed) {
    await saveWithoutFormatting(main.document);
  }
  return true;
}

/** The other changed files, with the saved text as the text before. Must run before saving them. */
async function otherChanges(
  main: vscode.TextDocument,
  changed: ReadonlyArray<vscode.TextDocument>,
): Promise<ReadonlyArray<Changed>> {
  const others = new Map<string, vscode.TextDocument>();
  for (const document of changed) {
    if (document.uri.scheme === 'file' && document.uri.toString() !== main.uri.toString()) {
      others.set(document.uri.toString(), document);
    }
  }
  const found = await Promise.all(
    [...others.values()].map(async (document) => {
      const before = await readText(document.uri);
      const after = document.getText();
      return before === undefined || before === after ? undefined : { document, before, after };
    }),
  );
  return found.filter((each) => each !== undefined);
}

/**
 * Saves without formatting, which works on the active editor only. Editors that were not open are
 * closed again.
 */
async function saveInBackground(documents: ReadonlyArray<vscode.TextDocument>): Promise<void> {
  for (const document of documents) {
    if (!document.isDirty) {
      continue;
    }
    // In its own tab, if it has one, so that no preview tab of the user is replaced.
    const [tab] = tabsOf(document.uri);
    await saveWithoutFormatting(document, { preview: false, viewColumn: tab?.group.viewColumn });
    if (tab === undefined) {
      await vscode.window.tabGroups.close(tabsOf(document.uri));
    }
  }
}

function tabsOf(uri: vscode.Uri): vscode.Tab[] {
  return vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .filter(
      ({ input }) =>
        input instanceof vscode.TabInputText && input.uri.toString() === uri.toString(),
    );
}
