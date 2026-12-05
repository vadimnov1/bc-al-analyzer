import type { Token } from '../lexer/token';
import type { Position } from '../model/position';
import { equalsIgnoreCase } from '../text/equals-ignore-case';
import type { CodeToken } from './conditional-views';

/** Cursor over the code tokens. Reading past the end keeps returning `endOfFile`. */
export class TokenStream {
  private index = 0;

  constructor(private readonly items: ReadonlyArray<CodeToken>) {}

  get position(): number {
    return this.index;
  }

  get isAtEnd(): boolean {
    return this.current.kind === 'endOfFile';
  }

  get current(): Token {
    return this.item(0).token;
  }

  get isConditional(): boolean {
    return this.item(0).isConditional;
  }

  /** End of the last consumed token. */
  get lastEnd(): Position {
    return this.item(this.index > 0 ? -1 : 0).token.span.end;
  }

  peek(distance: number): Token {
    return this.item(distance).token;
  }

  rewindTo(position: number): void {
    this.index = position;
  }

  advance(): Token {
    const token = this.current;
    if (!this.isAtEnd) {
      this.index += 1;
    }
    return token;
  }

  isKeyword(...keywords: ReadonlyArray<string>): boolean {
    return isKeywordToken(this.current, ...keywords);
  }

  isPunctuation(...texts: ReadonlyArray<string>): boolean {
    return isPunctuationToken(this.current, ...texts);
  }

  takeKeyword(keyword: string): boolean {
    return this.takeIf(this.isKeyword(keyword));
  }

  takePunctuation(text: string): boolean {
    return this.takeIf(this.isPunctuation(text));
  }

  private takeIf(condition: boolean): boolean {
    if (condition) {
      this.advance();
    }
    return condition;
  }

  private item(distance: number): CodeToken {
    const index = Math.max(0, Math.min(this.index + distance, this.items.length - 1));
    const item = this.items[index];
    if (item === undefined) {
      throw new Error('A token stream always ends with endOfFile');
    }
    return item;
  }
}

export function isKeywordToken(token: Token, ...keywords: ReadonlyArray<string>): boolean {
  return (
    token.kind === 'identifier' && keywords.some((keyword) => equalsIgnoreCase(token.text, keyword))
  );
}

export function isPunctuationToken(token: Token, ...texts: ReadonlyArray<string>): boolean {
  return token.kind === 'punctuation' && texts.includes(token.text);
}

export function isNameToken(token: Token): boolean {
  return token.kind === 'identifier' || token.kind === 'quotedIdentifier';
}
