import * as assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { AlWithQuickFixes } from '../../../src/features/al-language/al-quick-fixes';
import { AlLanguageCompiler } from '../../../src/features/build-verifier/al-compiler';
import { BuildVerifier } from '../../../src/features/build-verifier/build-verifier';
import { DocumentModelCache } from '../../../src/features/document-model-cache';
import { improveProject } from '../../../src/features/readability/improve-project';
import type { ReadabilityServices } from '../../../src/features/readability/improve-readability-command';
import { improveActiveEditor } from '../../../src/features/readability/improve-readability-command';
import type { ChangePreview } from '../../../src/features/readability/readability-preview';
import { ReadabilityPreview } from '../../../src/features/readability/readability-preview';

const FILES = [
  'ItemTools.Codeunit.al',
  'ItemCard.Page.al',
  'ItemReset.Codeunit.al',
  'ItemNote.crlf.al',
];
const SETTINGS = 'bcAlAnalyzer.readability';

/** The files may be stored with CRLF; the expectations are compared without. */
function lf(text: string): string {
  return text.replaceAll('\r\n', '\n');
}

function projectFolder(): string {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'the AL fixture project is not open');
  return folder.uri.fsPath;
}

function source(name: string): string {
  return path.join(projectFolder(), 'src', name);
}

function expectedText(name: string): string {
  const fixtures = path.join(projectFolder(), '..', 'after', name);
  return lf(readFileSync(fixtures, 'utf8'));
}

/** The text of the file in VS Code, which may not be saved. */
async function textOf(name: string): Promise<string> {
  const document = await vscode.workspace.openTextDocument(source(name));
  return lf(document.getText());
}

function onDisk(name: string): string {
  return lf(readFileSync(source(name), 'utf8'));
}

/** Opens the file like a user does, and waits until AL Language has looked at it. */
async function open(name: string, cursorAt: string): Promise<void> {
  const document = await vscode.workspace.openTextDocument(source(name));
  const editor = await vscode.window.showTextDocument(document);
  const position = document.positionAt(document.getText().indexOf(cursorAt));
  editor.selection = new vscode.Selection(position, position);
  const deadline = Date.now() + 60_000;
  while (vscode.languages.getDiagnostics(document.uri).length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

suite('Qualify with, in a real AL project', () => {
  const originals = new Map<string, string>();
  const cache = new DocumentModelCache();
  const preview = new ReadabilityPreview();
  const services: ReadabilityServices = {
    cache,
    preview,
    verifier: new BuildVerifier(new AlLanguageCompiler()),
    withFixes: new AlWithQuickFixes(),
  };

  suiteSetup(async () => {
    for (const name of FILES) {
      originals.set(name, readFileSync(source(name), 'utf8'));
    }
    await vscode.extensions.getExtension('ms-dynamics-smb.al')?.activate();
  });

  /** Puts the files back on disk and in VS Code. */
  teardown(async () => {
    await vscode.workspace.getConfiguration(SETTINGS).update('qualifyWith', undefined, true);
    await vscode.workspace.getConfiguration(SETTINGS).update('preview', undefined, true);
    for (const [name, text] of originals) {
      writeFileSync(source(name), text);
      const document = await vscode.workspace.openTextDocument(source(name));
      await vscode.window.showTextDocument(document);
      await vscode.commands.executeCommand('workbench.action.files.revert');
    }
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  });

  suiteTeardown(() => {
    cache.dispose();
    preview.dispose();
  });

  test('the object command qualifies every with statement, also nested ones', async () => {
    await open('ItemTools.Codeunit.al', 'Init()');

    const outcome = await improveActiveEditor(services, 'object');

    assert.ok(outcome.kind === 'changed', outcome.kind);
    assert.equal(outcome.result.kind, 'ok');
    assert.equal(outcome.withFixes, 3);
    assert.equal(await textOf('ItemTools.Codeunit.al'), expectedText('ItemTools.Codeunit.al'));
    assert.equal(onDisk('ItemTools.Codeunit.al'), expectedText('ItemTools.Codeunit.al'));
  });

  test('the object command qualifies the implicit with of a page, as AL Language does', async () => {
    await open('ItemCard.Page.al', 'OnAfterGetRecord');

    const outcome = await improveActiveEditor(services, 'object');

    assert.ok(outcome.kind === 'changed', outcome.kind);
    assert.equal(outcome.result.kind, 'ok');
    assert.equal(await textOf('ItemCard.Page.al'), expectedText('ItemCard.Page.object.al'));
  });

  test('the procedure command leaves the other procedures alone', async () => {
    await open('ItemTools.Codeunit.al', 'Init()');

    const outcome = await improveActiveEditor(services, 'routine');

    assert.ok(outcome.kind === 'changed', outcome.kind);
    assert.equal(outcome.withFixes, 2);
    const text = await textOf('ItemTools.Codeunit.al');
    assert.ok(text.includes('        with Item do begin'));
    assert.ok(text.includes('        ToItem.Description := FromItem.Description;'));
  });

  test('the project command changes every file, and Undo brings all of them back', async () => {
    await open('ItemReset.Codeunit.al', 'Reset');

    const outcome = await improveProject(services);

    assert.ok(outcome.kind === 'changed', outcome.kind);
    assert.ok(outcome.result.kind === 'ok', outcome.result.kind);
    assert.equal(outcome.summary.files, 4);
    const crlf = readFileSync(source('ItemNote.crlf.al'), 'utf8');
    assert.ok(crlf.includes('Item.Description') && !crlf.replaceAll('\r\n', '').includes('\n'));
    for (const name of FILES) {
      assert.equal(await textOf(name), expectedText(name), name);
      assert.equal(onDisk(name), expectedText(name), `${name} is saved`);
    }

    assert.equal(await outcome.result.undo(), true);
    for (const name of FILES) {
      const original = originals.get(name)?.replaceAll('\r\n', '\n');
      assert.equal(await textOf(name), original, name);
      assert.equal(onDisk(name), original, `${name} is saved`);
    }
  });

  test('a declined preview takes back the quick fixes and saves the file again', async () => {
    await vscode.workspace.getConfiguration(SETTINGS).update('preview', true, true);
    await open('ItemTools.Codeunit.al', 'Init()');
    const original = lf(originals.get('ItemTools.Codeunit.al') ?? '');
    const preview: ChangePreview = {
      confirm: (_document, before, afterwards) => {
        assert.equal(lf(before), original);
        assert.equal(lf(afterwards), expectedText('ItemTools.Codeunit.al'));
        return Promise.resolve(false);
      },
    };

    const outcome = await improveActiveEditor({ ...services, preview }, 'object');

    assert.deepEqual(outcome, { kind: 'cancelled' });
    assert.equal(await textOf('ItemTools.Codeunit.al'), original);
    assert.equal(onDisk('ItemTools.Codeunit.al'), original);
    const document = await vscode.workspace.openTextDocument(source('ItemTools.Codeunit.al'));
    assert.equal(document.isDirty, false);
  });

  test('typing during the preview keeps the typing, and nothing more is changed', async () => {
    await vscode.workspace.getConfiguration(SETTINGS).update('preview', true, true);
    await open('ItemTools.Codeunit.al', 'Init()');
    const preview: ChangePreview = {
      confirm: async (document) => {
        const edit = new vscode.WorkspaceEdit();
        edit.insert(document.uri, new vscode.Position(0, 0), '// typed\n');
        await vscode.workspace.applyEdit(edit);
        return true;
      },
    };

    const outcome = await improveActiveEditor({ ...services, preview }, 'object');

    assert.deepEqual(outcome, { kind: 'cancelled' });
    const expected = `// typed\n${expectedText('ItemTools.Codeunit.al')}`;
    assert.equal(await textOf('ItemTools.Codeunit.al'), expected);
  });

  test('with the setting off, with statements are left alone', async () => {
    await vscode.workspace.getConfiguration(SETTINGS).update('qualifyWith', false, true);
    await open('ItemTools.Codeunit.al', 'Init()');

    assert.deepEqual(await improveActiveEditor(services, 'object'), { kind: 'nothingToDo' });
    assert.equal(await textOf('ItemTools.Codeunit.al'), originals.get('ItemTools.Codeunit.al'));
  });
});
