import * as assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { CompilerError } from '../../src/core/verification/new-errors';
import type { AlCompiler, BuildResult } from '../../src/features/build-verifier/al-compiler';
import { BuildVerifier } from '../../src/features/build-verifier/build-verifier';

const OLD: CompilerError = { file: 'a', code: 'AL1', message: 'old', line: 1 };
const NEW: CompilerError = { file: 'a', code: 'AL2', message: 'new', line: 2 };

/** Answers the builds in order; `errorsAfter` replaces `errorsBefore` with the second build. */
class FakeCompiler implements AlCompiler {
  private builds = 0;

  constructor(
    private readonly results: ReadonlyArray<BuildResult>,
    private readonly errorsBefore: ReadonlyArray<CompilerError> = [],
    private readonly errorsAfter: ReadonlyArray<CompilerError> = [],
  ) {}

  build(): Promise<BuildResult> {
    this.builds += 1;
    return Promise.resolve(this.results[this.builds - 1] ?? 'unavailable');
  }

  errors(): ReadonlyArray<CompilerError> {
    return this.builds < 2 ? this.errorsBefore : this.errorsAfter;
  }
}

const { token } = new vscode.CancellationTokenSource();

async function openDocument(): Promise<vscode.TextDocument> {
  return vscode.workspace.openTextDocument({ content: 'before', language: 'plaintext' });
}

async function replaceAll(document: vscode.TextDocument, text: string): Promise<boolean> {
  const edit = new vscode.WorkspaceEdit();
  const end = document.positionAt(document.getText().length);
  edit.replace(document.uri, new vscode.Range(new vscode.Position(0, 0), end), text);
  return vscode.workspace.applyEdit(edit);
}

/** A change of the one document, as BuildVerifier expects it. */
async function changeTo(
  document: vscode.TextDocument,
  text: string,
): Promise<ReadonlyArray<vscode.TextDocument>> {
  return (await replaceAll(document, text)) ? [document] : [];
}

/** A saved AL file outside of any project; the fake compiler does not care. */
async function openFile(name: string, text: string): Promise<vscode.TextDocument> {
  const folder = mkdtempSync(path.join(tmpdir(), 'bc-al-analyzer-'));
  const file = path.join(folder, name);
  writeFileSync(file, text);
  return vscode.workspace.openTextDocument(file);
}

const TIMING = { settledMs: 150, timeoutMs: 1000, otherFilesMs: 0 };

suite('BuildVerifier', () => {
  const cases: ReadonlyArray<{ name: string; compiler: FakeCompiler; expected: object }> = [
    {
      name: 'a green build is ok',
      compiler: new FakeCompiler(['succeeded', 'succeeded']),
      expected: { kind: 'ok' },
    },
    {
      name: 'a change may fix a broken project',
      compiler: new FakeCompiler(['failed', 'succeeded'], [OLD]),
      expected: { kind: 'ok' },
    },
    {
      name: 'errors after a green build are new',
      compiler: new FakeCompiler(['succeeded', 'failed'], [], [NEW]),
      expected: { kind: 'newErrors', errors: [NEW] },
    },
    {
      name: 'a build that breaks without diagnostics is still reported',
      compiler: new FakeCompiler(['succeeded', 'failed']),
      expected: { kind: 'newErrors', errors: [] },
    },
    {
      name: 'old errors are not blamed on the change',
      compiler: new FakeCompiler(['failed', 'failed'], [OLD], [OLD]),
      expected: { kind: 'couldNotVerify', reason: 'brokenBefore' },
    },
    {
      name: 'new errors next to old ones are found',
      compiler: new FakeCompiler(['failed', 'failed'], [OLD], [OLD, NEW]),
      expected: { kind: 'newErrors', errors: [NEW] },
    },
    {
      name: 'a cancelled second build is never a success',
      compiler: new FakeCompiler(['succeeded', 'cancelled']),
      expected: { kind: 'couldNotVerify', reason: 'stopped' },
    },
    {
      name: 'no compiler is never a success',
      compiler: new FakeCompiler(['unavailable', 'unavailable']),
      expected: { kind: 'couldNotVerify', reason: 'compilerUnavailable' },
    },
  ];
  for (const { name, compiler, expected } of cases) {
    test(name, async () => {
      const document = await openDocument();
      const verifier = new BuildVerifier(compiler, {
        settledMs: 150,
        timeoutMs: 1000,
        otherFilesMs: 0,
      });

      const result = await verifier.run(document, token, () => changeTo(document, 'after'));

      const { undo, ...rest } = { undo: undefined, ...result };
      assert.deepEqual(rest, expected);
      assert.ok(undo);
      assert.equal(await undo(), true);
      assert.equal(document.getText(), 'before');
    });
  }

  test('nothing is changed when the first build does not finish', async () => {
    for (const kind of ['timedOut', 'cancelled'] as const) {
      const document = await openDocument();
      const verifier = new BuildVerifier(new FakeCompiler([kind]), TIMING);

      const result = await verifier.run(document, token, () => changeTo(document, 'after'));

      assert.deepEqual(result, { kind });
      assert.equal(document.getText(), 'before');
    }
  });

  test('undo keeps edits made after the change', async () => {
    const document = await openDocument();
    const verifier = new BuildVerifier(new FakeCompiler(['succeeded', 'succeeded']), {
      settledMs: 150,
      timeoutMs: 1000,
      otherFilesMs: 0,
    });
    const result = await verifier.run(document, token, () => changeTo(document, 'after'));
    await replaceAll(document, 'edited by the user');

    assert.ok('undo' in result);
    assert.equal(await result.undo(), false);
    assert.equal(document.getText(), 'edited by the user');
  });

  test('an unchanged document is not built again, and a second run waits its turn', async () => {
    const document = await openDocument();
    const verifier = new BuildVerifier(new FakeCompiler(['succeeded']), {
      settledMs: 150,
      timeoutMs: 1000,
      otherFilesMs: 0,
    });

    const first = verifier.run(document, token, () => Promise.resolve([]));
    const second = await verifier.run(document, token, () => Promise.resolve([document]));

    assert.deepEqual(second, { kind: 'busy' });
    assert.deepEqual(await first, { kind: 'unchanged' });
  });

  suite('changes of several files', () => {
    teardown(async () => {
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    });

    test('saves the other files, and Undo restores and saves all of them', async () => {
      const main = await openFile('Main.al', 'main before');
      const other = await openFile('Other.al', 'other before');
      const verifier = new BuildVerifier(new FakeCompiler(['succeeded', 'succeeded']), TIMING);

      const result = await verifier.run(main, token, async () => [
        ...(await changeTo(main, 'main after')),
        ...(await changeTo(other, 'other after')),
      ]);

      assert.equal(result.kind, 'ok');
      assert.equal(readFileSync(other.uri.fsPath, 'utf8'), 'other after');
      assert.equal(readFileSync(main.uri.fsPath, 'utf8'), 'main after');
      assert.ok('undo' in result);
      assert.equal(await result.undo(), true);
      assert.equal(other.getText(), 'other before');
      assert.equal(readFileSync(other.uri.fsPath, 'utf8'), 'other before');
      assert.equal(readFileSync(main.uri.fsPath, 'utf8'), 'main before');
    });

    test('Undo changes nothing when another changed file was edited since', async () => {
      const main = await openFile('Main.al', 'main before');
      const other = await openFile('Other.al', 'other before');
      const verifier = new BuildVerifier(new FakeCompiler(['succeeded', 'succeeded']), TIMING);
      const result = await verifier.run(main, token, async () => [
        ...(await changeTo(main, 'main after')),
        ...(await changeTo(other, 'other after')),
      ]);
      await replaceAll(other, 'edited by the user');

      assert.ok('undo' in result);
      assert.equal(await result.undo(), false);
      assert.equal(main.getText(), 'main after');
      assert.equal(other.getText(), 'edited by the user');
    });

    test('what the user types in another file meanwhile is not saved or undone', async () => {
      const main = await openFile('Main.al', 'main before');
      const typed = await openFile('Typed.al', 'typed before');
      const verifier = new BuildVerifier(new FakeCompiler(['succeeded', 'succeeded']), TIMING);

      const result = await verifier.run(main, token, async () => {
        await replaceAll(typed, 'typed by the user');
        return changeTo(main, 'main after');
      });

      assert.ok('undo' in result);
      assert.equal(readFileSync(typed.uri.fsPath, 'utf8'), 'typed before');
      assert.equal(await result.undo(), true);
      assert.equal(typed.getText(), 'typed by the user');
      assert.equal(main.getText(), 'main before');
    });
  });
});
