import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tokenize } from '../../../src/core/lexer/lexer';

function kindsAndTexts(source: string): ReadonlyArray<string> {
  return tokenize(source)
    .slice(0, -1)
    .map(({ kind, text }) => `${kind} ${text}`);
}

describe('tokenize', () => {
  it('unescapes quoted identifiers and keeps strings as source text', () => {
    assert.deepEqual(kindsAndTexts(`"a ""b""" 'it''s' @'x'`), [
      'quotedIdentifier a "b"',
      "string 'it''s'",
      "string @'x'",
    ]);
  });

  it('lets only verbatim strings span lines', () => {
    const [verbatim, afterVerbatim] = tokenize("@'a\r\nb' x");
    assert.equal(verbatim?.isTerminated, true);
    assert.equal(afterVerbatim?.span.start.line, 1);

    const [single, afterSingle] = tokenize("'a\r\nx");
    assert.equal(single?.isTerminated, false);
    assert.equal(afterSingle?.text, 'x');
  });

  it('recognizes directives only at the start of a line', () => {
    assert.deepEqual(kindsAndTexts('  #IF A and B\na #if'), [
      'directive if',
      'identifier a',
      'punctuation #',
      'identifier if',
    ]);
  });

  it('counts CRLF, LF and CR as one line break each', () => {
    const lines = tokenize('a\r\nb\nc\rd').map(({ span }) => span.start.line);
    assert.deepEqual(lines, [0, 1, 2, 3, 3]);
  });

  it('marks an unclosed block comment', () => {
    assert.equal(tokenize('/* a')[0]?.isTerminated, false);
  });

  it('keeps positions after a multi-line comment', () => {
    const name = tokenize('/* a\n b */ x')[1];
    assert.deepEqual(name?.span.start, { line: 1, character: 6, offset: 11 });
  });
});
