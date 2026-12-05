import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { AlWithQuickFixes } from '../../src/features/al-language/al-quick-fixes';
import type { AlCompiler, BuildResult } from '../../src/features/build-verifier/al-compiler';
import { BuildVerifier } from '../../src/features/build-verifier/build-verifier';
import { DocumentModelCache } from '../../src/features/document-model-cache';
import type { ReadabilityServices } from '../../src/features/readability/improve-readability-command';
import {
  IMPROVE_OBJECT_COMMAND,
  IMPROVE_PROJECT_COMMAND,
  IMPROVE_ROUTINE_COMMAND,
  improveActiveEditor,
} from '../../src/features/readability/improve-readability-command';
import type { ChangePreview } from '../../src/features/readability/readability-preview';
import { ReadabilityPreview } from '../../src/features/readability/readability-preview';

const extension = vscode.extensions.getExtension('bc-al-tools.bc-al-analyzer');

class FakeCompiler implements AlCompiler {
  constructor(
    private readonly results: BuildResult[],
    private readonly onBuild: () => void = () => undefined,
  ) {}

  build(): Promise<BuildResult> {
    this.onBuild();
    return Promise.resolve(this.results.shift() ?? 'unavailable');
  }

  errors(): ReadonlyArray<never> {
    return [];
  }
}

function fixture(name: string): string {
  assert.ok(extension, 'extension not found');
  const fixtures = path.join(extension.extensionPath, 'test', 'fixtures', 'improve-readability');
  return readFileSync(path.join(fixtures, name), 'utf8').replaceAll('\r\n', '\n');
}

const TIMING = { settledMs: 150, timeoutMs: 1000, otherFilesMs: 0 };

/** Answers the preview without a user; remembers what it was shown. */
class FakePreview implements ChangePreview {
  shown: { before: string; after: string } | undefined;

  constructor(private readonly answer: boolean) {}

  confirm(_document: vscode.TextDocument, before: string, after: string): Promise<boolean> {
    this.shown = { before, after };
    return Promise.resolve(this.answer);
  }
}

suite('Improve readability', () => {
  const cache = new DocumentModelCache();
  const preview = new ReadabilityPreview();
  // Untitled documents have no diagnostics of AL Language, so no quick fix runs here.
  const withFixes = new AlWithQuickFixes();

  suiteSetup(async () => {
    await extension?.activate();
  });

  suiteTeardown(() => {
    cache.dispose();
    preview.dispose();
  });

  teardown(async () => {
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  });

  function services(...results: BuildResult[]): ReadabilityServices {
    return {
      cache,
      preview,
      withFixes,
      verifier: new BuildVerifier(new FakeCompiler(results), {
        settledMs: 150,
        timeoutMs: 1000,
        otherFilesMs: 0,
      }),
    };
  }

  async function open(content: string, cursorAt: string): Promise<vscode.TextEditor> {
    const document = await vscode.workspace.openTextDocument({ content, language: 'al' });
    const editor = await vscode.window.showTextDocument(document);
    const position = document.positionAt(content.indexOf(cursorAt));
    editor.selection = new vscode.Selection(position, position);
    return editor;
  }

  test('the commands are registered', async () => {
    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes(IMPROVE_ROUTINE_COMMAND));
    assert.ok(commands.includes(IMPROVE_OBJECT_COMMAND));
    assert.ok(commands.includes(IMPROVE_PROJECT_COMMAND));
  });

  test('changes only the procedure at the cursor', async () => {
    const before = fixture('early-exit.al');
    const { document } = await open(before, 'Rec.Modify');

    const outcome = await improveActiveEditor(services('succeeded', 'succeeded'), 'routine');

    assert.ok(outcome.kind === 'changed');
    assert.equal(outcome.result.kind, 'ok');
    const isLoopDone = document.getText().includes('if not Rec.FindSet() then');
    assert.equal(isLoopDone, true);
    assert.ok(document.getText().includes('if Rec.FindSet() and (Amount <> 0) then begin'));
  });

  test('changes the whole object, and one undo brings everything back', async () => {
    const before = fixture('branches.al');
    const { document } = await open(before, 'MissingLbl');

    const outcome = await improveActiveEditor(services('succeeded', 'succeeded'), 'object');

    assert.ok(outcome.kind === 'changed');
    assert.equal(outcome.result.kind, 'ok');
    assert.equal(document.getText(), fixture('branches.after.al'));
    await vscode.commands.executeCommand('undo');
    assert.equal(document.getText(), before);
  });

  test('offers to undo when the project no longer builds', async () => {
    const before = fixture('branches.al');
    const { document } = await open(before, 'MissingLbl');

    const outcome = await improveActiveEditor(services('succeeded', 'failed'), 'object');

    assert.ok(outcome.kind === 'changed' && outcome.result.kind === 'newErrors');
    assert.equal(await outcome.result.undo(), true);
    assert.equal(document.getText(), before);
  });

  test('does nothing and does not build when there is nothing to improve', async () => {
    const before = fixture('branches.after.al');
    const { document } = await open(before, 'MissingLbl');

    assert.deepEqual(await improveActiveEditor(services(), 'object'), { kind: 'nothingToDo' });
    assert.equal(document.getText(), before);
  });

  test('changes the chosen procedure even when the cursor moves meanwhile', async () => {
    const { document } = await open(fixture('early-exit.al'), 'Rec.Modify');
    const compiler = new FakeCompiler(['succeeded', 'succeeded'], () => {
      const editor = vscode.window.activeTextEditor;
      assert.ok(editor);
      const elsewhere = document.positionAt(document.getText().indexOf('// Every customer'));
      editor.selection = new vscode.Selection(elsewhere, elsewhere);
    });
    const verifier = new BuildVerifier(compiler, TIMING);

    const outcome = await improveActiveEditor({ cache, preview, verifier, withFixes }, 'routine');

    assert.ok(outcome.kind === 'changed');
    assert.equal(outcome.plan.target, 'Loop');
    assert.ok(document.getText().includes('if Rec.FindSet() and (Amount <> 0) then begin'));
  });

  test('typing afterwards is an undo step of its own', async () => {
    const { document } = await open(fixture('branches.al'), 'MissingLbl');
    await improveActiveEditor(services('succeeded', 'succeeded'), 'object');
    await vscode.commands.executeCommand('type', { text: 'x' });
    await vscode.commands.executeCommand('undo');
    assert.equal(document.getText(), fixture('branches.after.al'));
  });

  test('leaves read-only views of AL code alone', async () => {
    const uri = vscode.Uri.parse('bc-al-analyzer-preview:/a.al');
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.languages.setTextDocumentLanguage(document, 'al');
    await vscode.window.showTextDocument(document);
    assert.deepEqual(await improveActiveEditor(services(), 'object'), { kind: 'notAl' });
  });

  test('does nothing outside of a procedure', async () => {
    await open(fixture('branches.al'), 'codeunit');
    assert.deepEqual(await improveActiveEditor(services(), 'routine'), { kind: 'nothingToDo' });
  });

  suite('with the preview on', () => {
    suiteSetup(async () => {
      await vscode.workspace
        .getConfiguration('bcAlAnalyzer.readability')
        .update('preview', true, true);
    });

    suiteTeardown(async () => {
      await vscode.workspace
        .getConfiguration('bcAlAnalyzer.readability')
        .update('preview', undefined, true);
    });

    test('shows the change after the first build and applies it when confirmed', async () => {
      const before = fixture('branches.al');
      const { document } = await open(before, 'MissingLbl');
      const fake = new FakePreview(true);

      const outcome = await improveActiveEditor(
        { ...services('succeeded', 'succeeded'), preview: fake },
        'object',
      );

      assert.ok(outcome.kind === 'changed' && outcome.result.kind === 'ok');
      assert.deepEqual(fake.shown, { before, after: fixture('branches.after.al') });
      assert.equal(document.getText(), fixture('branches.after.al'));
    });

    test('changes nothing when declined', async () => {
      const before = fixture('branches.al');
      const { document } = await open(before, 'MissingLbl');

      const outcome = await improveActiveEditor(
        { ...services('succeeded', 'succeeded'), preview: new FakePreview(false) },
        'object',
      );

      assert.deepEqual(outcome, { kind: 'cancelled' });
      assert.equal(document.getText(), before);
    });
  });
});
