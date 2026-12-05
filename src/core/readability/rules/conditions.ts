import { isPunctuationToken } from '../../parser/token-stream';
import {
  flip,
  groupEnd,
  isOperand,
  negate,
  operatorAt,
  singleComparison,
  standsAlone,
} from '../../statements/expression';
import type { RoutineBody } from '../../statements/routine-body';
import type { IfStatement, Statement, TokenRange } from '../../statements/statement';
import type { Rule, RoutineFacts, TextEdit } from '../rule';
import { editsFor } from '../rule';

/** `A = true` becomes `A`, `A <> true` becomes `not A`. */
export const booleanComparison: Rule = ({ body, facts }) =>
  editsFor(body.tokens.keys(), (index) => simplifyComparison(body, index, facts));

/** `not (A = B)` becomes `A <> B`. */
export const negatedComparison: Rule = ({ body }) =>
  editsFor(body.tokens.keys(), (index) => {
    if (
      operatorAt(body, index)?.text !== 'not' ||
      !isPunctuationToken(body.token(index + 1), '(')
    ) {
      return undefined;
    }
    const range = { first: index, last: groupEnd(body, index + 1) };
    const inner = { first: index + 2, last: range.last - 1 };
    const comparison = singleComparison(body, inner);
    if (comparison === undefined || hasComment(body, range)) {
      return undefined;
    }
    const text = flip(body, inner, comparison);
    return replace(body, range, standsAlone(body, range) ? text : `(${text})`);
  });

/** `if A then exit(true) else exit(false)` becomes `exit(A)`. */
export const returnCondition: Rule = ({ body, parts, facts }) =>
  facts.returnsBoolean
    ? editsFor(parts.all, (statement) =>
        statement.kind === 'if' ? toExit(body, statement) : undefined,
      )
    : [];

function toExit(body: RoutineBody, statement: IfStatement): TextEdit | undefined {
  const whenTrue = exitLiteral(body, statement.then);
  const whenFalse = statement.else && exitLiteral(body, statement.else);
  if (whenTrue === undefined || whenFalse === undefined || whenTrue === whenFalse) {
    return undefined;
  }
  if (hasComment(body, statement)) {
    return undefined;
  }
  const value = whenTrue ? body.textOf(statement.condition) : negate(body, statement.condition);
  return replace(body, statement, `exit(${value})`);
}

function exitLiteral(body: RoutineBody, statement: Statement): boolean | undefined {
  if (statement.kind !== 'exit' || statement.value === undefined) {
    return undefined;
  }
  const { first, last } = statement.value;
  return first === last ? literal(body, first) : undefined;
}

function simplifyComparison(
  body: RoutineBody,
  index: number,
  facts: RoutineFacts,
): TextEdit | undefined {
  const operator = operatorAt(body, index);
  if (operator === undefined || (operator.text !== '=' && operator.text !== '<>')) {
    return undefined;
  }
  const value = literal(body, operator.last + 1);
  const operand = { first: operandStart(body, index), last: index - 1 };
  const range = { first: operand.first, last: operator.last + 1 };
  const isVariant =
    operand.first === operand.last &&
    facts.variantNames.has(body.token(operand.first).text.toLowerCase());
  if (
    value === undefined ||
    isVariant ||
    !isOperand(body, operand) ||
    !standsAlone(body, range) ||
    hasComment(body, range)
  ) {
    return undefined;
  }
  const isPositive = (operator.text === '=') === value;
  return replace(body, range, `${isPositive ? '' : 'not '}${body.textOf(operand)}`);
}

/** First token of `Name`, `Rec.Method(X)` and the like that ends before `end`. */
function operandStart(body: RoutineBody, end: number): number {
  let index = end;
  let depth = 0;
  while (index > 0) {
    const previous = body.token(index - 1);
    if (isPunctuationToken(previous, ')', ']')) {
      depth += 1;
    } else if (isPunctuationToken(previous, '(', '[')) {
      depth -= 1;
    }
    const isPart =
      depth > 0 ||
      isPunctuationToken(previous, '.', '::', '(', '[') ||
      previous.kind === 'quotedIdentifier' ||
      (previous.kind === 'identifier' && isPartOfOperand(body, index, end));
    if (depth < 0 || !isPart) {
      return index;
    }
    index -= 1;
  }
  return index;
}

/** Two words in a row, as in `if Found`, do not belong to one operand. */
function isPartOfOperand(body: RoutineBody, index: number, end: number): boolean {
  return index === end || isPunctuationToken(body.token(index), '.', '::', '(', '[');
}

function literal(body: RoutineBody, index: number): boolean | undefined {
  if (body.isKeyword(index, 'true')) {
    return true;
  }
  return body.isKeyword(index, 'false') ? false : undefined;
}

function hasComment(body: RoutineBody, { first, last }: TokenRange): boolean {
  return body.hasComment(body.startOf(first), body.endOf(last));
}

function replace(body: RoutineBody, { first, last }: TokenRange, text: string): TextEdit {
  return { start: body.startOf(first), end: body.endOf(last), text };
}
