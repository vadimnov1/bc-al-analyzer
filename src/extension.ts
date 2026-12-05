import * as vscode from 'vscode';
import { AlWithQuickFixes } from './features/al-language/al-quick-fixes';
import { AlLanguageCompiler } from './features/build-verifier/al-compiler';
import { BuildVerifier } from './features/build-verifier/build-verifier';
import { DocumentModelCache } from './features/document-model-cache';
import { registerReadabilityCommands } from './features/readability/improve-readability-command';
import { ReadabilityPreview } from './features/readability/readability-preview';
import { registerCountRecordsCommand } from './features/record-variables/count-records-command';
import { RecordStatusBar } from './features/record-variables/record-status-bar';

/** VS Code cannot read status bar items back, so integration tests read the text here. */
export interface ExtensionApi {
  readonly recordStatusBarText: () => string | undefined;
}

export function activate(context: vscode.ExtensionContext): ExtensionApi {
  const output = vscode.window.createOutputChannel('BC AL Analyzer');
  const cache = new DocumentModelCache();
  const statusBar = new RecordStatusBar(cache);
  const preview = new ReadabilityPreview();
  const verifier = new BuildVerifier(new AlLanguageCompiler());
  context.subscriptions.push(
    output,
    cache,
    statusBar,
    preview,
    registerCountRecordsCommand(cache, output),
    registerReadabilityCommands({ cache, verifier, preview, withFixes: new AlWithQuickFixes() }),
  );
  return { recordStatusBarText: () => statusBar.text };
}

export function deactivate(): void {
  // Everything is disposed through context.subscriptions.
}
