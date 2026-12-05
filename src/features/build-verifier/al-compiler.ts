import * as vscode from 'vscode';
import type { CompilerError } from '../../core/verification/new-errors';
import { findAppJson } from '../al-project';

/** `unavailable`: not an AL project, no AL Language, or an unexpected answer. */
export type BuildResult = 'succeeded' | 'failed' | 'unavailable' | 'timedOut' | 'cancelled';

export interface AlCompiler {
  /** Builds the project of the document, which has to be in the active editor. */
  build(document: vscode.TextDocument, token: vscode.CancellationToken): Promise<BuildResult>;
  errors(): ReadonlyArray<CompilerError>;
}

const BUILD_COMMAND = 'al.package';
const BUILD_TIMEOUT_MS = 5 * 60_000;

/**
 * Builds through AL Language (ADR 0004). The command is not a documented API, so this class is the
 * only place that knows it. It builds the project of the active editor.
 */
export class AlLanguageCompiler implements AlCompiler {
  async build(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
  ): Promise<BuildResult> {
    // Outside of a project the command waits for the user to dismiss a message.
    const isInWorkspace = vscode.workspace.getWorkspaceFolder(document.uri) !== undefined;
    if (!isInWorkspace || (await findAppJson(document.uri)) === undefined) {
      return 'unavailable';
    }
    try {
      const build = vscode.commands.executeCommand(BUILD_COMMAND);
      return await firstOf(Promise.resolve(build).then(toBuildResult), token);
    } catch {
      return 'unavailable';
    }
  }

  errors(): ReadonlyArray<CompilerError> {
    return vscode.languages
      .getDiagnostics()
      .filter(([uri]) => uri.scheme === 'file' && uri.path.toLowerCase().endsWith('.al'))
      .flatMap(([uri, diagnostics]) =>
        diagnostics
          .filter(({ severity }) => severity === vscode.DiagnosticSeverity.Error)
          .map(({ code, message, range }) => ({
            file: uri.toString(),
            code: String(typeof code === 'object' ? code.value : (code ?? '')),
            message,
            line: range.start.line,
          })),
      );
  }
}

function toBuildResult(result: unknown): BuildResult {
  if (typeof result !== 'object' || result === null || !('success' in result)) {
    return 'unavailable';
  }
  switch (result.success) {
    case true:
      return 'succeeded';
    case false:
      return 'failed';
    default:
      return 'unavailable';
  }
}

async function firstOf(
  build: Promise<BuildResult>,
  token: vscode.CancellationToken,
): Promise<BuildResult> {
  let timer: NodeJS.Timeout | undefined;
  let subscription: vscode.Disposable | undefined;
  const stopped = new Promise<BuildResult>((resolve) => {
    timer = setTimeout(() => {
      resolve('timedOut');
    }, BUILD_TIMEOUT_MS);
    subscription = token.onCancellationRequested(() => {
      resolve('cancelled');
    });
  });
  try {
    return await Promise.race([build, stopped]);
  } finally {
    clearTimeout(timer);
    subscription?.dispose();
  }
}
