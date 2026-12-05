import { isPunctuationToken } from '../../parser/token-stream';
import type { RoutineBody } from '../../statements/routine-body';
import type { IfStatement, Statement, StatementSlot } from '../../statements/statement';
import type { Rule, RoutineFacts, TextEdit } from '../rule';
import { editsFor } from '../rule';
import { blockContent } from './block-content';

/** `if A then exit(1) else B` becomes `if A then exit(1); B`. */
export const unnecessaryElse: Rule = ({ body, parts, facts }) =>
  editsFor(
    parts.lists.flatMap(({ statements }) => statements),
    (statement) =>
      statement.kind === 'if' &&
      alwaysLeaves(body, statement.then, {
        ...facts,
        hasBuiltInError: facts.hasBuiltInError && !parts.isInWith(statement),
      })
        ? removeElse(body, statement)
        : undefined,
  );

/** `begin X; end` becomes `X` where one statement is expected. */
export const unnecessaryBeginEnd: Rule = ({ body, parts }) =>
  editsFor(parts.slots, (slot) => unwrapBlock(body, slot));

function removeElse(body: RoutineBody, statement: IfStatement): TextEdit | undefined {
  const { then, else: otherwise } = statement;
  if (otherwise === undefined || otherwise.kind === 'empty') {
    return undefined;
  }
  const start = body.endOf(then.last);
  const otherwiseStart = body.startOf(otherwise.first);
  if (body.hasComment(start, otherwiseStart)) {
    return undefined;
  }
  const indent = body.indentAt(body.startOf(statement.first));
  const separator = `;${body.newLine}${indent}`;
  if (otherwise.kind === 'block') {
    const content = blockContent(body, otherwise, statement.semicolon, indent);
    return content && { start, end: content.end, text: separator + content.text };
  }
  const end = body.endOf(otherwise.last);
  const text = body.reindent(otherwiseStart, end, body.indentAt(otherwiseStart), indent);
  return { start, end, text: separator + text };
}

function alwaysLeaves(body: RoutineBody, statement: Statement, facts: RoutineFacts): boolean {
  if (statement.kind === 'block') {
    const last = statement.statements.at(-1);
    return last !== undefined && alwaysLeaves(body, last, facts);
  }
  return (
    statement.kind === 'exit' ||
    (statement.kind === 'simple' && facts.hasBuiltInError && isError(body, statement, facts))
  );
}

/** Only with a text: `Error(ErrorInfo)` can be collected and then goes on. */
function isError(body: RoutineBody, { first }: Statement, facts: RoutineFacts): boolean {
  if (!body.isKeyword(first, 'error') || !isPunctuationToken(body.token(first + 1), '(')) {
    return false;
  }
  const argument = body.token(first + 2);
  const isWholeArgument = isPunctuationToken(body.token(first + 3), ',', ')');
  return (
    argument.kind === 'string' ||
    (isWholeArgument && facts.textNames.has(argument.text.toLowerCase()))
  );
}

function unwrapBlock(body: RoutineBody, { body: block, ownerFirst }: StatementSlot) {
  if (block.kind !== 'block' || block.statements.length !== 1) {
    return undefined;
  }
  const [only] = block.statements;
  if (only === undefined || only.kind === 'empty') {
    return undefined;
  }
  const next = block.last + 1;
  const isBeforeElse = body.isKeyword(next, 'else');
  if (isBeforeElse && endsWithOpenIf(only)) {
    return undefined;
  }
  if (!isBeforeElse && body.hasTrailingComment(block.last)) {
    return undefined;
  }
  const start = body.endOf(block.first - 1);
  const end = isBeforeElse ? body.startOf(next) : body.endOf(block.last);
  const onlyStart = body.startOf(only.first);
  const onlyEnd = body.endOf(only.last);
  if (body.hasComment(start, onlyStart) || body.hasComment(onlyEnd, end)) {
    return undefined;
  }
  const ownerIndent = body.indentAt(body.startOf(ownerFirst));
  const indent = ownerIndent + body.indentUnit;
  const text = body.reindent(onlyStart, onlyEnd, body.indentAt(onlyStart), indent);
  const tail = isBeforeElse ? body.newLine + ownerIndent : '';
  return { start, end, text: body.newLine + indent + text + tail };
}

/** An `else` after the statement would become its `else`. */
function endsWithOpenIf(statement: Statement): boolean {
  if (statement.kind === 'if') {
    return statement.else === undefined || endsWithOpenIf(statement.else);
  }
  return 'body' in statement && endsWithOpenIf(statement.body);
}
