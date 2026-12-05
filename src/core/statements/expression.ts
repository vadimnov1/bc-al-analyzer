import { isPunctuationToken } from '../parser/token-stream';
import type { RoutineBody } from './routine-body';
import type { TokenRange } from './statement';

export interface Operator extends TokenRange {
  readonly text: string;
}

const COMPARISONS: Readonly<Record<string, string | undefined>> = {
  '=': '<>',
  '<>': '=',
  '<': '>=',
  '>=': '<',
  '>': '<=',
  '<=': '>',
};
const WORD_OPERATORS = ['and', 'or', 'xor', 'not', 'in', 'is', 'as', 'div', 'mod'];
const LEFT_DELIMITERS = ['if', 'while', 'until'];
const RIGHT_DELIMITERS = ['then', 'do', 'end', 'else', 'until'];

export function negatedComparison(operator: string): string | undefined {
  return COMPARISONS[operator];
}

/** Operators outside of parentheses and brackets. `<>`, `<=` and `>=` are one operator. */
export function topLevelOperators(body: RoutineBody, range: TokenRange): ReadonlyArray<Operator> {
  const operators: Operator[] = [];
  let depth = 0;
  for (let index = range.first; index <= range.last; index += 1) {
    const token = body.token(index);
    if (isPunctuationToken(token, '(', '[')) {
      depth += 1;
    } else if (isPunctuationToken(token, ')', ']')) {
      depth -= 1;
    } else if (depth === 0) {
      const operator = operatorAt(body, index);
      if (operator !== undefined) {
        operators.push(operator);
        index = operator.last;
      }
    }
  }
  return operators;
}

export function operatorAt(body: RoutineBody, index: number): Operator | undefined {
  const { text, kind } = body.token(index);
  if (kind === 'identifier') {
    const isMember = index > 0 && isPunctuationToken(body.token(index - 1), '.', '::');
    const isWord = !isMember && body.isKeyword(index, ...WORD_OPERATORS);
    return isWord ? { text: text.toLowerCase(), first: index, last: index } : undefined;
  }
  if (kind !== 'punctuation' || text === '::' || !'+-*/=<>?:,&|@'.includes(text.charAt(0))) {
    return undefined;
  }
  const pair = text + body.token(index + 1).text;
  const isAdjacent = body.endOf(index) === body.startOf(index + 1);
  return isAdjacent && ['<>', '<=', '>=', '+=', '-=', '*=', '/='].includes(pair)
    ? { text: pair, first: index, last: index + 1 }
    : { text, first: index, last: index };
}

/** `Name`, `Rec.Get(X)`, `Enum::Value`, `Arr[1].Field`: no operator can bind to a part of it. */
export function isOperand(body: RoutineBody, range: TokenRange): boolean {
  const { kind } = body.token(range.first);
  return (
    range.last >= range.first &&
    (kind === 'identifier' || kind === 'quotedIdentifier') &&
    topLevelOperators(body, range).length === 0
  );
}

/** `(...)` as a whole, not `(a) + (b)`. */
export function isParenthesized(body: RoutineBody, range: TokenRange): boolean {
  return (
    isPunctuationToken(body.token(range.first), '(') && groupEnd(body, range.first) === range.last
  );
}

/** Index of the parenthesis that closes the one at `open`. */
export function groupEnd(body: RoutineBody, open: number): number {
  let depth = 0;
  for (let index = open; index < body.tokens.length; index += 1) {
    if (isPunctuationToken(body.token(index), '(', '[')) {
      depth += 1;
    } else if (isPunctuationToken(body.token(index), ')', ']')) {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return body.tokens.length - 1;
}

/** The only operator, when it is a comparison. Arithmetic beside it is fine. */
export function singleComparison(body: RoutineBody, range: TokenRange): Operator | undefined {
  const operators = topLevelOperators(body, range);
  const comparisons = operators.filter(({ text }) => negatedComparison(text) !== undefined);
  const isSimple = operators.every(
    ({ text }) =>
      negatedComparison(text) !== undefined || ['+', '-', '*', '/', 'div', 'mod'].includes(text),
  );
  return isSimple && comparisons.length === 1 ? comparisons[0] : undefined;
}

/** Text of the comparison with the opposite operator. */
export function flip(body: RoutineBody, range: TokenRange, operator: Operator): string {
  const left = body.text.slice(body.startOf(range.first), body.startOf(operator.first));
  const right = body.text.slice(body.endOf(operator.last), body.endOf(range.last));
  return left + (negatedComparison(operator.text) ?? operator.text) + right;
}

/** Text of the opposite condition, for a place where the whole condition stands alone. */
export function negate(body: RoutineBody, range: TokenRange): string {
  if (body.isKeyword(range.first, 'not')) {
    const rest = { first: range.first + 1, last: range.last };
    if (isParenthesized(body, rest)) {
      return body.textOf({ first: rest.first + 1, last: rest.last - 1 });
    }
    if (isOperand(body, rest)) {
      return body.textOf(rest);
    }
  }
  const comparison = singleComparison(body, range);
  if (comparison !== undefined) {
    return flip(body, range, comparison);
  }
  const text = body.textOf(range);
  return isOperand(body, range) || isParenthesized(body, range) ? `not ${text}` : `not (${text})`;
}

/** Whether nothing outside the range can bind to a part of it. */
export function standsAlone(body: RoutineBody, { first, last }: TokenRange): boolean {
  return (
    (isPunctuationToken(body.token(first - 1), '(', ',', ':=') ||
      body.isKeyword(first - 1, ...LEFT_DELIMITERS)) &&
    (isPunctuationToken(body.token(last + 1), ')', ',', ';') ||
      body.isKeyword(last + 1, ...RIGHT_DELIMITERS))
  );
}
