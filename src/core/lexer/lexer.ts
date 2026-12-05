import type { Position } from '../model/position';
import type { Token, TokenKind } from './token';

const BYTE_ORDER_MARK = '﻿';
const IDENTIFIER_START = /[\p{L}_]/u;
const IDENTIFIER_PART = /[\p{L}\p{Nd}_]/u;
const DIRECTIVE = /^#\s*(\w*)(.*)$/;

/** Splits AL source into tokens in one linear pass. Never throws. The last token is `endOfFile`. */
export function tokenize(source: string): ReadonlyArray<Token> {
  return new Lexer(source).run();
}

class Lexer {
  private readonly tokens: Token[] = [];
  private offset = 0;
  private line = 0;
  private lineStart = 0;
  /** A directive must be the first token of its line. */
  private lineHasToken = false;
  private start: Position = { line: 0, character: 0, offset: 0 };

  constructor(private readonly source: string) {}

  run(): ReadonlyArray<Token> {
    if (this.source.startsWith(BYTE_ORDER_MARK)) {
      this.offset = 1;
      this.lineStart = 1;
    }
    while (this.skipWhitespace()) {
      this.start = this.position();
      this.readToken();
    }
    this.start = this.position();
    this.push('endOfFile', '');
    return this.tokens;
  }

  private readToken(): void {
    const char = this.source.charAt(this.offset);
    const following = this.source.charAt(this.offset + 1);
    if (char === '/' && following === '/') {
      this.offset = this.endOfLine();
      this.push('comment', this.currentText());
    } else if (char === '/' && following === '*') {
      this.readBlockComment();
    } else if (char === '#' && !this.lineHasToken) {
      this.readDirective();
    } else if (char === '@' && following === "'") {
      this.offset += 1;
      this.readString(true);
    } else if (char === "'") {
      this.readString(false);
    } else if (char === '"') {
      this.readQuotedIdentifier();
    } else if (IDENTIFIER_START.test(char)) {
      this.readWord('identifier');
    } else if (char >= '0' && char <= '9') {
      this.readWord('number');
    } else {
      this.readPunctuation(char, following);
    }
  }

  private readWord(kind: TokenKind): void {
    while (
      this.offset < this.source.length &&
      IDENTIFIER_PART.test(this.source.charAt(this.offset))
    ) {
      this.offset += 1;
    }
    this.push(kind, this.currentText());
  }

  private readPunctuation(char: string, following: string): void {
    const isPair = char === ':' && (following === ':' || following === '=');
    this.offset += isPair ? 2 : 1;
    this.push('punctuation', this.currentText());
  }

  private readBlockComment(): void {
    const close = this.source.indexOf('*/', this.offset + 2);
    this.advanceTo(close < 0 ? this.source.length : close + 2);
    this.push('comment', this.currentText(), close >= 0);
  }

  private readDirective(): void {
    const end = this.endOfLine();
    const match = DIRECTIVE.exec(this.source.slice(this.offset, end));
    this.offset = end;
    this.push('directive', (match?.[1] ?? '').toLowerCase(), true, match?.[2] ?? '');
  }

  private readString(isMultiline: boolean): void {
    const { isTerminated } = this.readQuoted("'", isMultiline);
    this.push('string', this.currentText(), isTerminated);
  }

  private readQuotedIdentifier(): void {
    const { content, isTerminated } = this.readQuoted('"', false);
    this.push('quotedIdentifier', content.replaceAll('""', '"'), isTerminated);
  }

  /** A doubled quote is an escaped quote. */
  private readQuoted(
    quote: string,
    isMultiline: boolean,
  ): { content: string; isTerminated: boolean } {
    const contentStart = this.offset + 1;
    let end = contentStart;
    let isTerminated = false;
    while (end < this.source.length && !isTerminated) {
      const char = this.source.charAt(end);
      if (!isMultiline && (char === '\n' || char === '\r')) {
        break;
      }
      if (char !== quote) {
        end += 1;
      } else if (this.source.charAt(end + 1) === quote) {
        end += 2;
      } else {
        isTerminated = true;
      }
    }
    this.advanceTo(isTerminated ? end + 1 : end);
    return { content: this.source.slice(contentStart, end), isTerminated };
  }

  private skipWhitespace(): boolean {
    while (this.offset < this.source.length) {
      if (this.isLineBreak(this.offset)) {
        this.startLine(this.offset + 1);
      } else if (this.source.charAt(this.offset).trim() !== '') {
        return true;
      }
      this.offset += 1;
    }
    return false;
  }

  /** CRLF is one break, counted at its LF. A lone CR is a break too, as in VS Code. */
  private isLineBreak(offset: number): boolean {
    const char = this.source.charAt(offset);
    return char === '\n' || (char === '\r' && this.source.charAt(offset + 1) !== '\n');
  }

  private startLine(offset: number): void {
    this.line += 1;
    this.lineStart = offset;
    this.lineHasToken = false;
  }

  /** Moves over text that may contain line breaks. */
  private advanceTo(end: number): void {
    for (let index = this.offset; index < end; index += 1) {
      if (this.isLineBreak(index)) {
        this.startLine(index + 1);
      }
    }
    this.offset = end;
  }

  private endOfLine(): number {
    let end = this.offset;
    while (end < this.source.length && !this.isLineBreak(end) && this.source.charAt(end) !== '\r') {
      end += 1;
    }
    return end;
  }

  private currentText(): string {
    return this.source.slice(this.start.offset, this.offset);
  }

  private position(): Position {
    return { line: this.line, character: this.offset - this.lineStart, offset: this.offset };
  }

  private push(
    kind: TokenKind,
    text: string,
    isTerminated = true,
    directiveArgument?: string,
  ): void {
    if (kind !== 'comment') {
      this.lineHasToken = true;
    }
    const span = { start: this.start, end: this.position() };
    const argument = directiveArgument === undefined ? {} : { directiveArgument };
    this.tokens.push({ kind, text, span, isTerminated, ...argument });
  }
}
