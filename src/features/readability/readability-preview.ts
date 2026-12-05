import * as vscode from 'vscode';

const SCHEME = 'bc-al-analyzer-preview';

/** Shows a change and asks whether to keep it. */
export interface ChangePreview {
  /** False when the user declines, or when `token` is cancelled. */
  confirm(
    document: vscode.TextDocument,
    before: string,
    after: string,
    target: string,
    token: vscode.CancellationToken,
  ): Promise<boolean>;
}

/** Shows the text before and after side by side and asks whether to keep the change. */
export class ReadabilityPreview implements ChangePreview, vscode.Disposable {
  private readonly texts = new Map<string, string>();
  private readonly changed = new vscode.EventEmitter<vscode.Uri>();
  private readonly registration = vscode.workspace.registerTextDocumentContentProvider(SCHEME, {
    onDidChange: this.changed.event,
    provideTextDocumentContent: (uri) => this.texts.get(uri.toString()) ?? '',
  });

  async confirm(
    document: vscode.TextDocument,
    before: string,
    after: string,
    target: string,
    token: vscode.CancellationToken,
  ): Promise<boolean> {
    const left = this.show(document, 'before', before);
    const right = this.show(document, 'after', after);
    const title = vscode.l10n.t('{0}: improve readability', target);
    await vscode.commands.executeCommand('vscode.diff', left, right, title);
    const apply = vscode.l10n.t('Apply');
    const question = vscode.l10n.t('Apply the changes to {0}?', target);
    let subscription: vscode.Disposable | undefined;
    const cancelled = new Promise<undefined>((resolve) => {
      subscription = token.onCancellationRequested(() => {
        resolve(undefined);
      });
    });
    const choice = await Promise.race([
      vscode.window.showInformationMessage(question, apply),
      cancelled,
    ]);
    subscription?.dispose();
    await closePreviews();
    this.texts.clear();
    return choice === apply;
  }

  dispose(): void {
    this.registration.dispose();
    this.changed.dispose();
  }

  private show(document: vscode.TextDocument, side: string, text: string): vscode.Uri {
    const uri = vscode.Uri.from({ scheme: SCHEME, path: document.uri.path, query: side });
    this.texts.set(uri.toString(), text);
    this.changed.fire(uri);
    return uri;
  }
}

async function closePreviews(): Promise<void> {
  const tabs = vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .filter(
      ({ input }) => input instanceof vscode.TabInputTextDiff && input.modified.scheme === SCHEME,
    );
  await vscode.window.tabGroups.close(tabs);
}
