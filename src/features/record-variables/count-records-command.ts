import * as vscode from 'vscode';
import type { RecordVariablesResult } from '../../core/analyzers/record-variables';
import { recordVariablesAnalyzer } from '../../core/analyzers/record-variables';
import { isAlDocument } from '../al-document';
import type { DocumentModelCache } from '../document-model-cache';
import { detailLines, summaryText } from './record-text';

export const COUNT_RECORDS_COMMAND = 'bcAlAnalyzer.countRecordVariables';

/** The command returns the result so that other extensions and tests can use it. */
export function registerCountRecordsCommand(
  cache: DocumentModelCache,
  output: vscode.OutputChannel,
): vscode.Disposable {
  return vscode.commands.registerCommand(COUNT_RECORDS_COMMAND, () => countRecords(cache, output));
}

function countRecords(
  cache: DocumentModelCache,
  output: vscode.OutputChannel,
): RecordVariablesResult | undefined {
  const document = vscode.window.activeTextEditor?.document;
  if (document === undefined || !isAlDocument(document)) {
    void vscode.window.showWarningMessage(vscode.l10n.t('Open an AL file first.'));
    return undefined;
  }
  const result = recordVariablesAnalyzer.analyze(cache.get(document));
  void showResult(result, vscode.workspace.asRelativePath(document.uri), output);
  return result;
}

async function showResult(
  result: RecordVariablesResult,
  fileName: string,
  output: vscode.OutputChannel,
): Promise<void> {
  const showDetails = vscode.l10n.t('Details');
  const choice = await vscode.window.showInformationMessage(summaryText(result), showDetails);
  if (choice === showDetails) {
    output.appendLine(fileName);
    for (const line of detailLines(result)) {
      output.appendLine(line);
    }
    output.show(true);
  }
}
