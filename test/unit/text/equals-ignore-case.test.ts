import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { equalsIgnoreCase } from '../../../src/core/text/equals-ignore-case';

describe('equalsIgnoreCase', () => {
  const equal: ReadonlyArray<readonly [string, string]> = [
    ['Record', 'record'],
    ['RECORD', 'Record'],
    ['', ''],
  ];
  for (const [left, right] of equal) {
    it(`treats "${left}" and "${right}" as equal`, () => {
      assert.equal(equalsIgnoreCase(left, right), true);
    });
  }

  const different: ReadonlyArray<readonly [string, string]> = [
    ['Record', 'RecordRef'],
    ['Record', 'Recorb'],
    ['Record', ''],
  ];
  for (const [left, right] of different) {
    it(`treats "${left}" and "${right}" as different`, () => {
      assert.equal(equalsIgnoreCase(left, right), false);
    });
  }
});
