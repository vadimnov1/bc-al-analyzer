import * as vscode from 'vscode';
import { recordVariablesAnalyzer } from '../../core/analyzers/record-variables';
import { isAlDocument } from '../al-document';
import type { DocumentModelCache } from '../document-model-cache';
import { COUNT_RECORDS_COMMAND } from './count-records-command';
import { summaryText } from './record-text';

const SETTING = 'bcAlAnalyzer.statusBar.enabled';
const DEBOUNCE_MS = 300;

/** Shows the Record count of the active AL editor. */
export class RecordStatusBar implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(
    'bcAlAnalyzer.records',
    vscode.StatusBarAlignment.Right,
    100,
  );
  private readonly subscriptions: ReadonlyArray<vscode.Disposable>;
  private timer: NodeJS.Timeout | undefined;
  private shownText: string | undefined;

  constructor(private readonly cache: DocumentModelCache) {
    this.item.name = vscode.l10n.t('AL Record variables');
    this.item.command = COUNT_RECORDS_COMMAND;
    this.subscriptions = [
      vscode.window.onDidChangeActiveTextEditor(() => {
        this.update();
      }),
      vscode.workspace.onDidChangeTextDocument(({ document }) => {
        if (document === vscode.window.activeTextEditor?.document && isAlDocument(document)) {
          this.updateSoon();
        }
      }),
      // Also fires when the language of an open document changes.
      vscode.workspace.onDidOpenTextDocument((document) => {
        if (document === vscode.window.activeTextEditor?.document) {
          this.update();
        }
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration(SETTING)) {
          this.update();
        }
      }),
    ];
    this.update();
  }

  /** What the user sees; undefined while hidden. */
  get text(): string | undefined {
    return this.shownText;
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
    this.item.dispose();
  }

  private updateSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.update();
    }, DEBOUNCE_MS);
  }

  private update(): void {
    clearTimeout(this.timer);
    const document = vscode.window.activeTextEditor?.document;
    const isEnabled = vscode.workspace.getConfiguration().get<boolean>(SETTING, true);
    if (document === undefined || !isAlDocument(document) || !isEnabled) {
      this.shownText = undefined;
      this.item.hide();
      return;
    }
    const result = recordVariablesAnalyzer.analyze(this.cache.get(document));
    this.shownText = `$(database) ${vscode.l10n.t('Records: {0}', result.total)}`;
    this.item.text = this.shownText;
    this.item.tooltip = summaryText(result);
    this.item.show();
  }
}
