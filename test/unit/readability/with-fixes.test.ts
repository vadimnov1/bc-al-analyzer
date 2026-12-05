import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { WithDiagnostic, WithFix } from '../../../src/core/readability/with-fixes';
import { planWithFixes, withKindOf } from '../../../src/core/readability/with-fixes';

function at(code: string, start: number, file = 'a.al'): WithDiagnostic {
  return { file, code, start };
}

const SPAN = { start: 100, end: 200 };

describe('withKindOf', () => {
  const cases: ReadonlyArray<[string, string | undefined]> = [
    ['AL0604', 'implicit'],
    ['AL0605', 'implicit'],
    ['AL0606', 'explicit'],
    ['AL0607', 'explicit'],
    ['al0606', 'explicit'],
    ['AL0603', undefined],
    ['AA0005', undefined],
    ['', undefined],
  ];
  for (const [code, kind] of cases) {
    it(`${code || 'no code'} is ${kind ?? 'not a with'}`, () => {
      assert.equal(withKindOf(code), kind);
    });
  }
});

describe('planWithFixes', () => {
  const cases: ReadonlyArray<{
    readonly name: string;
    readonly diagnostics: ReadonlyArray<WithDiagnostic>;
    readonly target: 'routine' | 'object' | 'project';
    readonly expected: ReadonlyArray<WithFix>;
  }> = [
    {
      name: 'nothing to do without diagnostics',
      diagnostics: [],
      target: 'routine',
      expected: [],
    },
    {
      name: 'other diagnostics are ignored',
      diagnostics: [at('AL0603', 120), at('AA0005', 130)],
      target: 'object',
      expected: [],
    },
    {
      name: 'a routine fixes every place one by one, from the end to the start',
      diagnostics: [at('AL0605', 110), at('AL0607', 150), at('AL0604', 130)],
      target: 'routine',
      expected: [
        { file: 'a.al', kind: 'explicit', scope: 'one', start: 150 },
        { file: 'a.al', kind: 'implicit', scope: 'one', start: 130 },
        { file: 'a.al', kind: 'implicit', scope: 'one', start: 110 },
      ],
    },
    {
      name: 'places outside of the routine or object are left alone',
      diagnostics: [at('AL0607', 99), at('AL0607', 100), at('AL0607', 200), at('AL0607', 201)],
      target: 'routine',
      expected: [
        { file: 'a.al', kind: 'explicit', scope: 'one', start: 200 },
        { file: 'a.al', kind: 'explicit', scope: 'one', start: 100 },
      ],
    },
    {
      name: 'an object fixes with statements one by one first',
      diagnostics: [at('AL0605', 110), at('AL0607', 120), at('AL0606', 180)],
      target: 'object',
      expected: [
        { file: 'a.al', kind: 'explicit', scope: 'one', start: 180 },
        { file: 'a.al', kind: 'explicit', scope: 'one', start: 120 },
      ],
    },
    {
      name: 'then the implicit with of the whole object, from its first place on',
      diagnostics: [at('AL0605', 170), at('AL0604', 110), at('AL0605', 300)],
      target: 'object',
      expected: [
        { file: 'a.al', kind: 'implicit', scope: 'object', start: 110 },
        { file: 'a.al', kind: 'implicit', scope: 'object', start: 170 },
      ],
    },
    {
      name: 'a project fixes the implicit with of all files at once',
      diagnostics: [at('AL0607', 5, 'a.al'), at('AL0605', 40, 'b.al'), at('AL0605', 9, 'b.al')],
      target: 'project',
      expected: [
        { file: 'b.al', kind: 'implicit', scope: 'project', start: 9 },
        { file: 'b.al', kind: 'implicit', scope: 'project', start: 40 },
      ],
    },
    {
      name: 'then all with statements of the project at once',
      diagnostics: [at('AL0607', 50, 'b.al'), at('AL0606', 5, 'a.al')],
      target: 'project',
      expected: [
        { file: 'a.al', kind: 'explicit', scope: 'project', start: 5 },
        { file: 'b.al', kind: 'explicit', scope: 'project', start: 50 },
      ],
    },
  ];
  for (const { name, diagnostics, target, expected } of cases) {
    it(name, () => {
      const span = target === 'project' ? undefined : SPAN;
      assert.deepEqual(planWithFixes(diagnostics, target, span), expected);
    });
  }

  it('needs the span of a routine or object', () => {
    assert.deepEqual(planWithFixes([at('AL0607', 120)], 'object', undefined), []);
  });
});
