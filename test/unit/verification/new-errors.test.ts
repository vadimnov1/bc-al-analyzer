import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CompilerError } from '../../../src/core/verification/new-errors';
import { findNewErrors } from '../../../src/core/verification/new-errors';

function error(message: string, line = 0, file = 'a.al'): CompilerError {
  return { file, code: 'AL0118', message, line };
}

describe('findNewErrors', () => {
  it('ignores known errors that moved to another line', () => {
    assert.deepEqual(findNewErrors([error('x', 1)], [error('x', 9)]), []);
  });

  it('reports an error in another file', () => {
    const other = error('x', 0, 'b.al');
    assert.deepEqual(findNewErrors([error('x')], [error('x'), other]), [other]);
  });

  it('reports one more of the same error', () => {
    const second = error('x', 5);
    assert.deepEqual(findNewErrors([error('x', 1)], [error('x', 1), second]), [second]);
  });

  it('does not report fixed errors', () => {
    assert.deepEqual(findNewErrors([error('x'), error('y')], [error('y')]), []);
  });
});
