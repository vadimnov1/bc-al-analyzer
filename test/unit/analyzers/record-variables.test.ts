import * as assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import type { RecordVariable } from '../../../src/core/analyzers/record-variables';
import { recordVariablesAnalyzer } from '../../../src/core/analyzers/record-variables';
import { parseAl } from '../../../src/core/parser/parser';

const FIXTURES = path.join('test', 'fixtures', recordVariablesAnalyzer.id);

function read(file: string): string {
  return readFileSync(path.join(FIXTURES, file), 'utf8');
}

/** `category name: table @routine [flags]`, the notation of the expected files. */
function describeVariable(variable: RecordVariable): string {
  const { category, name, table, routine, isTemporary, arrayDims, isConditional } = variable;
  return [
    `${category} ${name}: ${table ?? '?'}`,
    ...(routine === undefined ? [] : [`@${routine}`]),
    ...(isTemporary ? ['[temporary]'] : []),
    ...(arrayDims === undefined ? [] : [`[array ${arrayDims.join(',')}]`]),
    ...(isConditional ? ['[conditional]'] : []),
  ].join(' ');
}

describe('record-variables fixtures', () => {
  const fixtures = readdirSync(FIXTURES).filter((file) => file.endsWith('.al'));

  for (const fixture of fixtures) {
    it(fixture, () => {
      const expected = JSON.parse(read(fixture.replace(/\.al$/, '.expected.json'))) as unknown;

      const result = recordVariablesAnalyzer.analyze(parseAl(read(fixture)));

      const actual = {
        total: result.total,
        byCategory: Object.fromEntries(
          Object.entries(result.byCategory).filter(([, count]) => count > 0),
        ),
        byTable: Object.fromEntries(
          result.byTable.map(({ table, count }) => [table ?? '?', count]),
        ),
        variables: result.variables.map(describeVariable),
      };
      assert.deepEqual(actual, expected);
    });
  }
});

describe('record-variables totals', () => {
  it('are kept per object and per routine', () => {
    const result = recordVariablesAnalyzer.analyze(parseAl(read('scopes.al')));

    assert.deepEqual(
      result.objects.map(({ kind, name, count }) => ({ kind, name, count })),
      [{ kind: 'codeunit', name: 'Sales Helper', count: 8 }],
    );
    assert.deepEqual(
      result.objects[0]?.routines.map(({ name, count }) => `${name} ${String(count)}`),
      ['OnRun 1', 'Post 3', 'GetCustomer 1', 'Unnamed 0'],
    );
  });

  it('point at the variable name, also with CRLF and a BOM', () => {
    for (const fixture of ['scopes.al', 'scopes-bom.crlf.al']) {
      const customer = recordVariablesAnalyzer.analyze(parseAl(read(fixture))).variables[0];

      assert.deepEqual(
        [customer?.span.start.line, customer?.span.start.character, customer?.span.end.character],
        [3, 8, 16],
        fixture,
      );
    }
  });
});
