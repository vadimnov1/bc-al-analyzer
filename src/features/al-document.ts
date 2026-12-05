import type * as vscode from 'vscode';

export const AL_LANGUAGE_ID = 'al';

export function isAlDocument(document: vscode.TextDocument): boolean {
  return document.languageId === AL_LANGUAGE_ID;
}

/** Not the read-only side of a diff, a symbol preview and the like. */
export function isEditableAlDocument(document: vscode.TextDocument): boolean {
  return isAlDocument(document) && ['file', 'untitled'].includes(document.uri.scheme);
}
