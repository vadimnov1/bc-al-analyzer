import * as assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { parseAl } from '../../../src/core/parser/parser';
import type {
  ReadabilityOptions,
  ReadabilityPlan,
  ReadabilityScope,
} from '../../../src/core/readability/improve-readability';
import {
  applyEdits,
  findTarget,
  improveFileReadability,
  improveReadability,
} from '../../../src/core/readability/improve-readability';

const FIXTURES = path.join('test', 'fixtures', 'improve-readability');
const OPTIONS: ReadabilityOptions = { runtime: 15, useContinue: true, ifChainToCase: true };

function read(file: string): string {
  return readFileSync(path.join(FIXTURES, file), 'utf8');
}

function plan(
  source: string,
  at: string | number = 'begin',
  scope: ReadabilityScope = 'object',
  options = OPTIONS,
): ReadabilityPlan {
  const offset = typeof at === 'number' ? at : source.indexOf(at);
  const file = parseAl(source);
  return improveReadability(source, file, findTarget(file, offset, scope), options);
}

function improve(source: string): string {
  return applyEdits(source, plan(source).edits);
}

describe('improve-readability fixtures', () => {
  const befores = readdirSync(FIXTURES).filter(
    (file) => file.endsWith('.al') && !file.includes('after'),
  );
  for (const before of befores) {
    const after = before.includes('.crlf')
      ? before.replace('.crlf.al', '-after.crlf.al')
      : before.replace('.al', '.after.al');

    it(before, () => {
      assert.equal(improve(read(before)), read(after));
    });

    it(`${before} is stable after one run`, () => {
      assert.equal(improve(read(after)), read(after));
    });
  }
});

describe('improveReadability', () => {
  const source = read('early-exit.al');

  it('changes only the routine at the offset', () => {
    const offset = source.indexOf('Rec.Modify');
    const result = plan(source, offset, 'routine');

    assert.equal(result.target, 'Loop');
    assert.equal(result.edits.length, 1);
    assert.deepEqual([...result.applied], [['earlyExitLoop', 1]]);
  });

  it('counts attributes as part of the routine', () => {
    const attributed = 'codeunit 1 A { [TryFunction]\n[Scope(1)]\nprocedure P() begin end; }';
    assert.equal(plan(attributed, 'TryFunction', 'routine').target, 'P');
  });

  it('follows the target when the text moves, and gives up when it is replaced', () => {
    const target = findTarget(parseAl(source), source.indexOf('Rec.Modify'), 'routine');
    const moved = `// new line\n${source}`;
    const renamed = source.replace('procedure Loop()', 'procedure Other()');

    assert.equal(improveReadability(moved, parseAl(moved), target, OPTIONS).edits.length, 1);
    assert.equal(improveReadability(renamed, parseAl(renamed), target, OPTIONS).edits.length, 0);
  });

  it('gives up on absurd nesting instead of stopping half-way', () => {
    const nested = `${'not ('.repeat(90)}A = 1${')'.repeat(90)}`;
    const fine = `codeunit 1 A { procedure P(A: Integer) begin if ${nested} then P(1); P(2); end; }`;
    const absurd = fine.replace(nested, `${'not ('.repeat(900)}A = 1${')'.repeat(900)}`);

    assert.deepEqual(plan(fine).skipped, []);
    assert.deepEqual(plan(absurd).skipped, [{ name: 'P', reason: 'tooComplex' }]);
  });

  it('finds nothing outside of routines and objects', () => {
    assert.equal(plan(source, 0, 'routine').target, undefined);
    assert.equal(plan('// nothing', 0).target, undefined);
  });

  it('uses continue only from runtime 15 on, and when enabled', () => {
    const loops = read('continue.al');
    const usesContinue = (options: ReadabilityOptions): boolean =>
      plan(loops, 'begin', 'object', options).applied.has('continueInLoop');

    assert.equal(usesContinue(OPTIONS), true);
    assert.equal(usesContinue({ ...OPTIONS, runtime: 14.2 }), false);
    assert.equal(usesContinue({ useContinue: true, ifChainToCase: false }), false);
    assert.equal(usesContinue({ ...OPTIONS, useContinue: false }), false);
  });

  it('reports why routines are skipped', () => {
    assert.deepEqual(plan(read('skipped.al')).skipped, [
      { name: 'Preprocessor', reason: 'preprocessor' },
      { name: 'Unclosed', reason: 'syntax' },
    ]);
  });

  it('never throws on truncated code and keeps it parsable', () => {
    for (let length = 0; length < source.length; length += 1) {
      const truncated = source.slice(0, length);
      assert.doesNotThrow(() => plan(truncated, Math.floor(length / 2)));
    }
  });

  it('does not overflow the stack on deep nesting', () => {
    const body = `${'begin '.repeat(20_000)}${'end; '.repeat(20_000)}`;
    const deep = `codeunit 1 A { procedure P() ${body} }`;
    assert.deepEqual(plan(deep).skipped, [{ name: 'P', reason: 'syntax' }]);
  });
});

describe('improveFileReadability', () => {
  function improveFile(source: string): string {
    return applyEdits(source, improveFileReadability(source, parseAl(source), OPTIONS).edits);
  }

  it('improves every object of the file', () => {
    const source = `${read('branches.al')}\n${read('early-exit.al')}`;
    const expected = `${read('branches.after.al')}\n${read('early-exit.after.al')}`;

    const result = improveFileReadability(source, parseAl(source), OPTIONS);

    assert.equal(applyEdits(source, result.edits), expected);
    assert.deepEqual(result.changedObjects, [0, 1]);
  });

  it('names only the objects it changes', () => {
    const source = `${read('branches.after.al')}\n${read('early-exit.al')}`;
    assert.deepEqual(improveFileReadability(source, parseAl(source), OPTIONS).changedObjects, [1]);
  });

  it('works inside the implicitwith pragma that AL Language adds', () => {
    const wrap = (text: string): string =>
      `#pragma implicitwith disable\n${text}#pragma implicitwith restore\n`;
    assert.equal(improveFile(wrap(read('branches.al'))), wrap(read('branches.after.al')));
  });

  it('has nothing to do in a file without objects', () => {
    const result = improveFileReadability('// empty\n', parseAl('// empty\n'), OPTIONS);
    assert.deepEqual(result.edits, []);
    assert.deepEqual(result.changedObjects, []);
  });
});
