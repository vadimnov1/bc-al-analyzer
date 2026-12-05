import * as vscode from 'vscode';
import type { WithFixScope } from '../../core/readability/with-fixes';

/**
 * Runs the `with` quick fixes of AL Language (ADR 0006). Their command is not a documented API, so
 * this class is the only place that knows it.
 */
export interface WithQuickFixes {
  /**
   * Runs the fix at the diagnostic. Returns the documents that changed among those that `isTarget`
   * accepts; changes of other documents (the user typing, output) are not the fix.
   */
  run(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    scope: WithFixScope,
    isTarget: (document: vscode.TextDocument) => boolean,
    token: vscode.CancellationToken,
  ): Promise<ReadonlyArray<vscode.TextDocument>>;
}

export interface QuickFixTiming {
  /** How long AL Language may take to start changing one place, or a whole project. */
  readonly startMs: number;
  readonly startProjectMs: number;
  /** The change is complete when no document changed for this long. */
  readonly quietMs: number;
}

const COMMAND = 'al/runCodeAction';
/** Measured with AL 18.1: one place takes 0.01 to 0.2 seconds. */
const TIMING: QuickFixTiming = { startMs: 10_000, startProjectMs: 120_000, quietMs: 500 };
const SUFFIXES: Readonly<Record<WithFixScope, string>> = {
  one: '',
  object: '_all',
  project: 'Project',
};

interface AlCommandArgument {
  readonly identifier: string;
}

export class AlWithQuickFixes implements WithQuickFixes {
  constructor(private readonly timing = TIMING) {}

  async run(
    document: vscode.TextDocument,
    diagnostic: vscode.Diagnostic,
    scope: WithFixScope,
    isTarget: (document: vscode.TextDocument) => boolean,
    token: vscode.CancellationToken,
  ): Promise<ReadonlyArray<vscode.TextDocument>> {
    const command = await findCommand(document, diagnostic.range, scope);
    if (command === undefined || token.isCancellationRequested) {
      return [];
    }
    const startMs = scope === 'project' ? this.timing.startProjectMs : this.timing.startMs;
    const changes = new DocumentChanges(isTarget, startMs, this.timing.quietMs);
    const cancellation = token.onCancellationRequested(() => {
      changes.stop();
    });
    try {
      // The promise of the command never resolves (ADR 0006), so only its edits are awaited. When
      // it fails, nothing will change.
      const args: ReadonlyArray<unknown> = command.arguments ?? [];
      Promise.resolve(vscode.commands.executeCommand(command.command, ...args)).catch(() => {
        changes.stop();
      });
      return await changes.settled();
    } finally {
      cancellation.dispose();
      changes.dispose();
    }
  }
}

async function findCommand(
  document: vscode.TextDocument,
  range: vscode.Range,
  scope: WithFixScope,
): Promise<vscode.Command | undefined> {
  let actions: ReadonlyArray<vscode.CodeAction | vscode.Command> | undefined;
  try {
    actions = await vscode.commands.executeCommand<
      ReadonlyArray<vscode.CodeAction | vscode.Command> | undefined
    >('vscode.executeCodeActionProvider', document.uri, range);
  } catch {
    return undefined;
  }
  const commands = new Map<string, vscode.Command>();
  for (const action of actions ?? []) {
    // A plain Command has a string here; a CodeAction has its command.
    const command = typeof action.command === 'object' ? action.command : undefined;
    const identifier = identifierOf(command);
    if (command && identifier !== undefined) {
      commands.set(identifier, command);
    }
  }
  // The identifier of one place is the one that also exists with the suffix of the document.
  const bases = [...commands.keys()].filter((id) => commands.has(`${id}Document`));
  const base = bases.length === 1 ? bases[0] : undefined;
  return base === undefined ? undefined : commands.get(base + SUFFIXES[scope]);
}

function identifierOf(command: vscode.Command | undefined): string | undefined {
  if (command?.command !== COMMAND) {
    return undefined;
  }
  const argument: unknown = command.arguments?.[0];
  return isAlArgument(argument) ? argument.identifier : undefined;
}

function isAlArgument(value: unknown): value is AlCommandArgument {
  return (
    typeof value === 'object' &&
    value !== null &&
    'identifier' in value &&
    typeof value.identifier === 'string'
  );
}

/**
 * Collects changed target documents until none changed for a while, or nothing started in time.
 * Other changes do not move the timer.
 */
class DocumentChanges implements vscode.Disposable {
  private readonly documents = new Set<vscode.TextDocument>();
  private readonly subscription: vscode.Disposable;
  private timer: NodeJS.Timeout | undefined;
  private resolve: (() => void) | undefined;
  private readonly done: Promise<void>;

  constructor(
    isTarget: (document: vscode.TextDocument) => boolean,
    startMs: number,
    private readonly quietMs: number,
  ) {
    this.done = new Promise((resolve) => {
      this.resolve = resolve;
    });
    this.timer = setTimeout(() => this.resolve?.(), startMs);
    this.subscription = vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      if (contentChanges.length > 0 && isTarget(document)) {
        this.documents.add(document);
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.resolve?.(), this.quietMs);
      }
    });
  }

  /** Ends the wait now, with what changed so far. */
  stop(): void {
    this.resolve?.();
  }

  async settled(): Promise<ReadonlyArray<vscode.TextDocument>> {
    await this.done;
    return [...this.documents];
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.subscription.dispose();
  }
}
