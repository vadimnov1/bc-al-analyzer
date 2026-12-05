import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { RecordVariablesResult } from '../../src/core/analyzers/record-variables';
import type { ExtensionApi } from '../../src/extension';

const COMMAND = 'bcAlAnalyzer.countRecordVariables';
const SETTING = 'bcAlAnalyzer.statusBar.enabled';
const extension = vscode.extensions.getExtension<ExtensionApi>('bc-al-tools.bc-al-analyzer');

async function openFixture(name: string): Promise<vscode.TextEditor> {
  assert.ok(extension, 'extension not found');
  const fixtures = path.join(extension.extensionPath, 'test', 'fixtures', 'record-variables');
  const document = await vscode.workspace.openTextDocument(path.join(fixtures, name));
  return vscode.window.showTextDocument(document);
}

async function waitForStatusBar(expected: string | undefined): Promise<void> {
  const deadline = Date.now() + 5000;
  while (extension?.exports.recordStatusBarText() !== expected && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(extension?.exports.recordStatusBarText(), expected);
}

suite('Extension', () => {
  suiteSetup(async () => {
    assert.ok(extension, 'extension not found');
    await extension.activate();
  });

  teardown(async () => {
    await vscode.workspace
      .getConfiguration()
      .update(SETTING, undefined, vscode.ConfigurationTarget.Global);
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  });

  test('requires the AL Language extension', () => {
    const manifest = extension?.packageJSON as { extensionDependencies?: unknown } | undefined;
    assert.deepEqual(manifest?.extensionDependencies, ['ms-dynamics-smb.al']);
    assert.ok(vscode.extensions.getExtension('ms-dynamics-smb.al'));
  });

  test('the command counts the active AL file', async () => {
    const { document } = await openFixture('scopes.al');
    assert.equal(document.languageId, 'al');

    const result = await vscode.commands.executeCommand<RecordVariablesResult>(COMMAND);

    assert.equal(result.total, 8);
  });

  test('the command returns nothing for other files', async () => {
    const document = await vscode.workspace.openTextDocument({ content: 'x', language: 'json' });
    await vscode.window.showTextDocument(document);

    assert.equal(await vscode.commands.executeCommand(COMMAND), undefined);
    await waitForStatusBar(undefined);
  });

  test('the status bar follows edits', async () => {
    const editor = await openFixture('scopes.al');
    await waitForStatusBar('$(database) Records: 8');

    await editor.edit((edit) => {
      edit.insert(new vscode.Position(3, 0), '        Added: Record Resource;\n');
    });

    await waitForStatusBar('$(database) Records: 9');
  });

  test('the status bar can be turned off', async () => {
    await openFixture('scopes.al');
    await waitForStatusBar('$(database) Records: 8');

    await vscode.workspace
      .getConfiguration()
      .update(SETTING, false, vscode.ConfigurationTarget.Global);

    await waitForStatusBar(undefined);
  });
});
