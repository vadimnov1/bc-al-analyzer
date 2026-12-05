import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAl } from '../../../src/core/parser/parser';

const PROCEDURE = [
  'procedure P(A: Record Customer)',
  'var',
  'B: Record Item;',
  'begin',
  'B.Get();',
  'end;',
  '',
].join('\n');

const SHAPES: Readonly<Record<string, string>> = {
  '10,000 lines': `codeunit 1 A {\n${PROCEDURE.repeat(1700)}}`,
  'strings on one line': `codeunit 1 A { trigger OnRun() begin ${`F('ab', "cd");`.repeat(20_000)} end; }`,
  'nested braces': `codeunit 1 A ${'{'.repeat(50_000)}`,
  'many declarations': `codeunit 1 A { var ${'C: Record Customer; '.repeat(200_000)} }`,
  'many #if': '#if A\n#else\n#endif\n'.repeat(5000),
  'nested #if': '#if A\n'.repeat(20_000),
  'many symbols': Array.from({ length: 400 }, (_, i) => `#if S${String(i)}\n#endif\n`).join(''),
  'many #elif': `#if A\n${Array.from({ length: 900 }, (_, i) => `#elif S${String(i)}\n`).join('')}#endif`,
  'deep condition': `#if ${'('.repeat(100_000)}\n#endif\n`,
};

describe('parseAl on absurd input', () => {
  for (const [name, source] of Object.entries(SHAPES)) {
    it(`stays fast and does not throw: ${name}`, () => {
      const start = performance.now();

      assert.doesNotThrow(() => parseAl(source));

      // Quadratic behaviour takes far longer; the margin keeps slow CI machines green.
      assert.ok(performance.now() - start < 3000);
    });
  }
});
