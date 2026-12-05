import type { Span } from '../model/position';

export type TokenKind =
  | 'identifier'
  | 'quotedIdentifier'
  | 'string'
  | 'number'
  | 'punctuation'
  | 'comment'
  | 'directive'
  | 'endOfFile';

export interface Token {
  readonly kind: TokenKind;
  /** Quoted identifiers without quotes, lower-cased directive name without `#`, else source text. */
  readonly text: string;
  readonly span: Span;
  /** What follows the name of a directive, such as the condition of `#if`. */
  readonly directiveArgument?: string;
  /** False when a string, quoted identifier or block comment is not closed. */
  readonly isTerminated: boolean;
}
