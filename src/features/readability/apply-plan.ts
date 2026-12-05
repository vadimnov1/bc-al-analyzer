import * as vscode from 'vscode';
import type { Span } from '../../core/model/position';
import { parseAl } from '../../core/parser/parser';
import type {
  FileReadabilityPlan,
  ReadabilityPlan,
  ReadabilityTarget,
} from '../../core/readability/improve-readability';
import { spanOfTarget } from '../../core/readability/improve-readability';

const FORMAT_TIMEOUT_MS = 10_000;
const INSIDE_UNDO_STEP = { undoStopBefore: false, undoStopAfter: true };

/**
 * Edits and formats the target as one undo step. Returns whether the document changed. The plan
 * must have been made from the current text.
 */
export async function applyPlan(
  editor: vscode.TextEditor,
  plan: ReadabilityPlan,
  target: ReadabilityTarget,
): Promise<boolean> {
  const { document } = editor;
  if (plan.edits.length === 0) {
    return false;
  }
  const isApplied = await editor.edit(
    (builder) => {
      for (const { start, end, text } of plan.edits) {
        const range = new vscode.Range(document.positionAt(start), document.positionAt(end));
        builder.replace(range, text);
      }
    },
    { undoStopBefore: true, undoStopAfter: false },
  );
  if (isApplied && !(await format(editor, target))) {
    await closeUndoStep(editor);
  }
  return isApplied;
}

/** What the user types next must not become part of the undo step. */
async function closeUndoStep(editor: vscode.TextEditor): Promise<void> {
  await editor.edit((builder) => {
    builder.insert(new vscode.Position(0, 0), '');
  }, INSIDE_UNDO_STEP);
}

/**
 * Edits and formats a document that need not be in an editor: the objects of the plan are formatted.
 * Returns whether the document changed. The plan must have been made from the current text.
 */
export async function applyFilePlan(
  document: vscode.TextDocument,
  plan: FileReadabilityPlan,
): Promise<boolean> {
  if (plan.edits.length === 0) {
    return false;
  }
  const change = new vscode.WorkspaceEdit();
  for (const { start, end, text } of plan.edits) {
    change.replace(
      document.uri,
      new vscode.Range(document.positionAt(start), document.positionAt(end)),
      text,
    );
  }
  if (!(await vscode.workspace.applyEdit(change))) {
    return false;
  }
  const { objects } = parseAl(document.getText());
  const settings = vscode.workspace.getConfiguration('editor', document);
  const options = {
    tabSize: settings.get<number>('tabSize', 4),
    insertSpaces: settings.get<boolean>('insertSpaces', true),
  };
  const formatting: vscode.TextEdit[] = [];
  for (const index of plan.changedObjects) {
    const span = objects[index]?.span;
    if (span !== undefined) {
      formatting.push(...(await formattingOf(document, options, rangeOf(span))));
    }
  }
  if (formatting.length > 0) {
    const edit = new vscode.WorkspaceEdit();
    edit.set(document.uri, formatting);
    await vscode.workspace.applyEdit(edit);
  }
  return true;
}

/** Formats only the routine or object that was changed. Returns whether it edited anything. */
async function format(editor: vscode.TextEditor, target: ReadabilityTarget): Promise<boolean> {
  const { document } = editor;
  const span = spanOfTarget(parseAl(document.getText()), target);
  if (span === undefined) {
    return false;
  }
  const range = rangeOf(span);
  const edits = await formattingOf(document, editor.options, range);
  if (edits.length === 0) {
    return false;
  }
  return editor.edit((builder) => {
    for (const { range: place, newText } of edits) {
      builder.replace(place, newText);
    }
  }, INSIDE_UNDO_STEP);
}

function rangeOf(span: Span): vscode.Range {
  return new vscode.Range(span.start.line, 0, span.end.line, span.end.character);
}

/** Formatting is a courtesy: without it the code is still correct. Only edits inside `range`. */
async function formattingOf(
  document: vscode.TextDocument,
  { tabSize, insertSpaces }: vscode.TextEditorOptions,
  range: vscode.Range,
): Promise<ReadonlyArray<vscode.TextEdit>> {
  const { version } = document;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      resolve(undefined);
    }, FORMAT_TIMEOUT_MS);
  });
  try {
    const request = vscode.commands.executeCommand<ReadonlyArray<vscode.TextEdit> | undefined>(
      'vscode.executeFormatRangeProvider',
      document.uri,
      range,
      { tabSize, insertSpaces },
    );
    const edits = (await Promise.race([request, timeout])) ?? [];
    return document.version === version ? edits.filter((edit) => range.contains(edit.range)) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
