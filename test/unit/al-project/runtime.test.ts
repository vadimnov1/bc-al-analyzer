import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRuntime } from '../../../src/core/al-project/runtime';

describe('parseRuntime', () => {
  const cases: ReadonlyArray<readonly [string, number | undefined]> = [
    ['{ "runtime": "15.0" }', 15],
    ['﻿{ "runtime": "14.2" }', 14.2],
    ['{ "name": "x" }', undefined],
    ['{ "runtime": "latest" }', undefined],
    ['not json', undefined],
    ['null', undefined],
  ];
  for (const [text, expected] of cases) {
    it(`reads ${JSON.stringify(text)}`, () => {
      assert.equal(parseRuntime(text), expected);
    });
  }
});
