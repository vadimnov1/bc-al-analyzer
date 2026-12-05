import { negate } from '../../statements/expression';
import type { RoutineBody } from '../../statements/routine-body';
import type { BlockStatement, IfStatement, Statement } from '../../statements/statement';
import type { Rule, TextEdit } from '../rule';
import { editsFor } from '../rule';
import { blockContent } from './block-content';

/** Only bodies of this many statements are worth a guard; a loop always is. */
const MIN_STATEMENTS = 2;

/** `if A then repeat ... until B` at the end of a routine becomes `if not A then exit; repeat ...`. */
export const earlyExitLoop: Rule = ({ body, parts, facts }) => {
  const last = parts.lists[0]?.statements.slice(-1) ?? [];
  return editsFor(facts.canExit ? last : [], (statement) =>
    guard(body, statement, 'exit', isRepeat),
  );
};

/** The same for a block of several statements. */
export const earlyExit: Rule = ({ body, parts, facts }) => {
  const last = parts.lists[0]?.statements.slice(-1) ?? [];
  return editsFor(facts.canExit ? last : [], (statement) =>
    guard(body, statement, 'exit', isLongBlock),
  );
};

/** The same at the end of a loop, with `continue`. Needs runtime 15. */
export const continueInLoop: Rule = ({ body, parts, facts }) =>
  editsFor(parts.lists, ({ owner, statements }) => {
    const last = statements.at(-1);
    const canContinue = facts.hasContinueStatement && owner === 'loop';
    return canContinue && last !== undefined && !parts.isInWith(last)
      ? guard(body, last, 'continue', (then) => isRepeat(then) || isLongBlock(then))
      : undefined;
  });

function isRepeat(then: Statement): boolean {
  const [only] = then.kind === 'block' && then.statements.length === 1 ? then.statements : [then];
  return only?.kind === 'repeat';
}

function isLongBlock(then: Statement): boolean {
  return then.kind === 'block' && then.statements.length >= MIN_STATEMENTS;
}

function guard(
  body: RoutineBody,
  statement: Statement,
  jump: 'exit' | 'continue',
  isWorthIt: (then: Statement) => boolean,
): TextEdit | undefined {
  if (statement.kind !== 'if' || statement.elseIndex !== undefined || !isWorthIt(statement.then)) {
    return undefined;
  }
  const { then } = statement;
  const start = body.startOf(statement.first);
  const headerEnd = then.kind === 'block' ? body.endOf(then.first) : body.startOf(then.first);
  if (body.hasComment(start, headerEnd)) {
    return undefined;
  }
  const indent = body.indentAt(start);
  const header = [
    `if ${negate(body, statement.condition)} then`,
    `${indent}${body.indentUnit}${jump};`,
    indent,
  ].join(body.newLine);
  if (then.kind === 'block') {
    return guardBlock(body, statement, then, header);
  }
  const thenStart = body.startOf(then.first);
  const thenEnd = body.endOf(then.last);
  const text = body.reindent(thenStart, thenEnd, body.indentAt(thenStart), indent);
  return { start, end: thenEnd, text: header + text };
}

function guardBlock(
  body: RoutineBody,
  statement: IfStatement,
  then: BlockStatement,
  header: string,
): TextEdit | undefined {
  const start = body.startOf(statement.first);
  const content = blockContent(body, then, statement.semicolon, body.indentAt(start));
  return content && { start, end: content.end, text: header + content.text };
}
