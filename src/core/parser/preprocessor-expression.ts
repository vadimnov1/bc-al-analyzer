/** Condition of `#if` / `#elif`. */
export interface PreprocessorExpression {
  /** Lower-cased, without duplicates. */
  readonly symbols: ReadonlySet<string>;
  evaluate(isDefined: (symbol: string) => boolean): boolean;
}

type Node = (isDefined: (symbol: string) => boolean) => boolean;

/** Guards the recursion against absurd input. */
const MAX_DEPTH = 50;
const TOKEN = /<>|[()=]|[\p{L}_][\p{L}\p{Nd}_]*|\S/gu;
const SYMBOL = /^[\p{L}_]/u;

/** Returns undefined when the condition is missing or malformed. */
export function parsePreprocessorExpression(text: string): PreprocessorExpression | undefined {
  const code = text.replace(/\/\/.*$/, '');
  return new ExpressionParser(code.toLowerCase().match(TOKEN) ?? []).parse();
}

class ExpressionParser {
  private readonly symbols = new Set<string>();
  private index = 0;
  private depth = 0;

  constructor(private readonly tokens: ReadonlyArray<string>) {}

  parse(): PreprocessorExpression | undefined {
    const evaluate = this.parseOr();
    return evaluate === undefined || this.index < this.tokens.length
      ? undefined
      : { symbols: this.symbols, evaluate };
  }

  private parseOr(): Node | undefined {
    return this.parseBinary(
      ['or'],
      () => this.parseAnd(),
      (_operator, a, b) => a || b,
    );
  }

  private parseAnd(): Node | undefined {
    return this.parseBinary(
      ['and'],
      () => this.parseEquality(),
      (_operator, a, b) => a && b,
    );
  }

  private parseEquality(): Node | undefined {
    return this.parseBinary(
      ['=', '<>'],
      () => this.parseUnary(),
      (operator, a, b) => (operator === '=') === (a === b),
    );
  }

  private parseBinary(
    operators: ReadonlyArray<string>,
    parseOperand: () => Node | undefined,
    combine: (operator: string, left: boolean, right: boolean) => boolean,
  ): Node | undefined {
    const first = parseOperand();
    const rest: { operator: string; operand: Node }[] = [];
    let operator = this.tokens[this.index];
    while (operator !== undefined && operators.includes(operator)) {
      this.index += 1;
      const operand = parseOperand();
      if (operand === undefined) {
        return undefined;
      }
      rest.push({ operator, operand });
      operator = this.tokens[this.index];
    }
    if (first === undefined || rest.length === 0) {
      return first;
    }
    return (isDefined) =>
      rest.reduce(
        (left, right) => combine(right.operator, left, right.operand(isDefined)),
        first(isDefined),
      );
  }

  private parseUnary(): Node | undefined {
    this.depth += 1;
    const node = this.depth > MAX_DEPTH ? undefined : this.parseOperand();
    this.depth -= 1;
    return node;
  }

  private parseOperand(): Node | undefined {
    const token = this.tokens[this.index] ?? '';
    this.index += 1;
    if (token === 'not') {
      const operand = this.parseUnary();
      return operand && ((isDefined) => !operand(isDefined));
    }
    if (token === '(') {
      const inner = this.parseOr();
      const isClosed = this.tokens[this.index] === ')';
      this.index += 1;
      return isClosed ? inner : undefined;
    }
    if (token === 'true' || token === 'false') {
      return () => token === 'true';
    }
    if (!SYMBOL.test(token) || token === 'and' || token === 'or') {
      return undefined;
    }
    this.symbols.add(token);
    return (isDefined) => isDefined(token);
  }
}
