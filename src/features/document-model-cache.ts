import * as vscode from 'vscode';
import type { AlFile } from '../core/model/al-file';
import { parseAl } from '../core/parser/parser';

interface CacheEntry {
  readonly version: number;
  readonly file: AlFile;
}

/** Parses each document version once and shares the model between features. */
export class DocumentModelCache implements vscode.Disposable {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly closeSubscription = vscode.workspace.onDidCloseTextDocument((document) => {
    this.entries.delete(document.uri.toString());
  });

  get(document: vscode.TextDocument): AlFile {
    const key = document.uri.toString();
    const cached = this.entries.get(key);
    if (cached?.version === document.version) {
      return cached.file;
    }
    const file = parseAl(document.getText());
    this.entries.set(key, { version: document.version, file });
    return file;
  }

  dispose(): void {
    this.closeSubscription.dispose();
    this.entries.clear();
  }
}
