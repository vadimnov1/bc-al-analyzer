import * as assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { parseAl } from '../../../src/core/parser/parser';

const FIXTURES = path.join('test', 'fixtures', 'record-variables');

describe('parseAl', () => {
  it('reads the file header and the object headers', () => {
    const file = parseAl(`
      namespace Contoso.Sales;
      using Microsoft.Sales.Customer;
      tableextension 50100 "Customer Ext" extends Customer { }
      interface IFoo { }
    `);

    assert.equal(file.namespace, 'Contoso.Sales');
    assert.deepEqual(file.usings, ['Microsoft.Sales.Customer']);
    assert.deepEqual(
      file.objects.map(({ kind, id, name, target }) => ({ kind, id, name, target })),
      [
        { kind: 'tableextension', id: 50100, name: 'Customer Ext', target: 'Customer' },
        { kind: 'interface', id: undefined, name: 'IFoo', target: undefined },
      ],
    );
    assert.deepEqual(file.diagnostics, []);
  });

  it('reads routine kinds, access and parameter passing', () => {
    const { objects } = parseAl(`codeunit 1 A {
      trigger OnRun() begin end;
      local procedure B(var X: Integer; Y: Integer) begin end;
      protected procedure C() begin end;
    }`);
    const routines = objects.flatMap((object) => object.routines);

    assert.deepEqual(
      routines.map(({ kind, name, access }) => `${access} ${kind} ${name}`),
      ['public trigger OnRun', 'local procedure B', 'protected procedure C'],
    );
    assert.deepEqual(
      routines[1]?.parameters.map(({ byRef }) => byRef),
      [true, false],
    );
  });

  for (const unclosed of ['var X: Integer;', 'var X:', 'procedure P(', 'procedure P() begin if']) {
    it(`finds the next object after the unclosed "${unclosed}"`, () => {
      const file = parseAl(`codeunit 1 A { ${unclosed}
codeunit 2 B { }`);

      assert.deepEqual(
        file.objects.map(({ name }) => name),
        ['A', 'B'],
      );
      assert.deepEqual(
        file.diagnostics.map(({ message }) => message),
        ['Missing } before the next object'],
      );
    });
  }

  it('survives every truncation of every fixture', () => {
    for (const fixture of readdirSync(FIXTURES).filter((file) => file.endsWith('.al'))) {
      const source = readFileSync(path.join(FIXTURES, fixture), 'utf8');
      for (let length = 0; length <= source.length; length += 1) {
        assert.doesNotThrow(
          () => parseAl(source.slice(0, length)),
          `${fixture} at ${String(length)}`,
        );
        assert.doesNotThrow(
          () => parseAl(source.slice(length)),
          `${fixture} from ${String(length)}`,
        );
      }
    }
  });
});
