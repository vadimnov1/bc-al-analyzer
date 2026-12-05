import type { Token } from '../lexer/token';
import { isKeywordToken } from '../parser/token-stream';
import type { BlockStatement, TokenRange } from './statement';

/** The text from `begin` to `end` of a routine, its tokens and its statements. */
export class RoutineBody {
  readonly newLine: string;
  readonly indentUnit: string;
  private readonly multilineStrings: ReadonlyArray<Token>;

  constructor(
    readonly text: string,
    /** Without comments; ends with `endOfFile`. */
    readonly tokens: ReadonlyArray<Token>,
    readonly comments: ReadonlyArray<Token>,
    readonly root: BlockStatement,
  ) {
    this.newLine = text.includes('\r\n') ? '\r\n' : '\n';
    this.indentUnit = text.includes('\n\t') ? '\t' : '    ';
    this.multilineStrings = tokens.filter(
      ({ kind, span }) => kind === 'string' && span.start.line < span.end.line,
    );
  }

  /** The token, or `endOfFile` outside of the body. */
  token(index: number): Token {
    const token = this.tokens[index] ?? this.tokens.at(-1);
    if (token === undefined) {
      throw new Error('A routine body always ends with endOfFile');
    }
    return token;
  }

  startOf(index: number): number {
    return this.token(index).span.start.offset;
  }

  endOf(index: number): number {
    return this.token(index).span.end.offset;
  }

  textOf({ first, last }: TokenRange): string {
    return last < first ? '' : this.text.slice(this.startOf(first), this.endOf(last));
  }

  isKeyword(index: number, ...keywords: ReadonlyArray<string>): boolean {
    return index >= 0 && isKeywordToken(this.token(index), ...keywords);
  }

  hasComment(start: number, end: number): boolean {
    const comment = this.comments[this.firstCommentAfter(start)];
    return comment !== undefined && comment.span.start.offset < end;
  }

  /** Nothing but white space follows the token on its line. */
  endsLine(index: number): boolean {
    const { line, offset } = this.token(index).span.end;
    const comment = this.comments[this.firstCommentAfter(offset)];
    const next = this.token(index + 1);
    const isFollowedByCode = next.kind !== 'endOfFile' && next.span.start.line === line;
    return !isFollowedByCode && comment?.span.start.line !== line;
  }

  /** A comment follows the token, or the `;` after it, on the same line. */
  hasTrailingComment(index: number): boolean {
    const isSemicolonNext = this.token(index + 1).text === ';' && this.isSameLine(index, index + 1);
    const { line, offset } = this.token(isSemicolonNext ? index + 1 : index).span.end;
    return (
      this.comments[this.firstCommentAfter(offset)]?.span.start.line === line ||
      this.hasComment(this.endOf(index), offset)
    );
  }

  /** A comment is on the line where the token ends, before or after it. */
  hasCommentOnLine(index: number): boolean {
    const { line, offset } = this.token(index).span.end;
    const next = this.firstCommentAfter(offset);
    return (
      this.comments[next]?.span.start.line === line ||
      this.comments[next - 1]?.span.end.line === line
    );
  }

  /** Index of the first comment that ends after `offset`. */
  private firstCommentAfter(offset: number): number {
    let low = 0;
    let high = this.comments.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      const comment = this.comments[middle];
      if (comment !== undefined && comment.span.end.offset <= offset) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  }

  /** Whether the two tokens start on the same line, the first one measured at its end. */
  isSameLine(first: number, second: number): boolean {
    return this.token(first).span.end.line === this.token(second).span.start.line;
  }

  /** Leading white space of the line that holds `offset`. */
  indentAt(offset: number): string {
    const lineStart = this.text.lastIndexOf('\n', offset - 1) + 1;
    return /^[ \t]*/.exec(this.text.slice(lineStart))?.[0] ?? '';
  }

  /** Part of the body with every line but the first moved from one indentation to another. */
  reindent(start: number, end: number, from: string, to: string): string {
    const part = this.text.slice(start, end);
    const isInString = (offset: number): boolean =>
      this.multilineStrings.some(
        ({ span }) => span.start.offset < offset && offset < span.end.offset,
      );
    return part.replace(/\n([ \t]*)(?=[^\s])/g, (match, indent: string, index: number) => {
      const isMovable = indent.startsWith(from) && !isInString(start + index + 1);
      return isMovable ? `\n${to}${indent.slice(from.length)}` : match;
    });
  }
}
