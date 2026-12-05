import type { RoutineBody } from '../../statements/routine-body';
import type { Statement } from '../../statements/statement';
import type { Rule, TextEdit } from '../rule';
import { editsFor } from '../rule';

/** Removes empty statements from lists, and `exit;` at the end of a routine. */
export const redundantStatements: Rule = ({ body, parts, facts }) => {
  const lists = parts.lists.filter(({ statements }) => statements.length > 1);
  const empty = editsFor(
    lists.flatMap(({ statements }) => statements.filter(({ kind }) => kind === 'empty')),
    (statement) => removeStatement(body, statement),
  );
  const last = lists[0]?.owner === 'routine' ? lists[0].statements.slice(-1) : [];
  const exits = last.filter((statement) => statement.kind === 'exit' && !statement.value);
  return empty.length > 0 || !facts.canExit
    ? empty
    : editsFor(exits, (statement) => removeStatement(body, statement));
};

/** Starts every statement of a block or `repeat` on its own line. */
export const oneStatementPerLine: Rule = ({ body, parts }) =>
  [body.root, ...parts.all]
    .map(openList)
    .filter((list) => list !== undefined)
    .map(({ opener, last, statements }) => ({
      start: body.startOf(opener),
      end: body.endOf(last),
      edits: breakLines(body, opener, statements),
    }))
    .filter(({ edits }) => edits.length > 0);

interface OpenList {
  readonly opener: number;
  readonly last: number;
  readonly statements: ReadonlyArray<Statement>;
}

function openList(statement: Statement): OpenList | undefined {
  const { first, last } = statement;
  if (statement.kind === 'block' || statement.kind === 'repeat') {
    return { opener: first, last, statements: statement.statements };
  }
  return statement.kind === 'case' && statement.elseIndex !== undefined
    ? { opener: statement.elseIndex, last, statements: statement.elseStatements }
    : undefined;
}

function breakLines(
  body: RoutineBody,
  opener: number,
  statements: ReadonlyArray<Statement>,
): ReadonlyArray<TextEdit> {
  const [first] = statements;
  if (first === undefined) {
    return [];
  }
  const openerIndent = body.indentAt(body.startOf(opener));
  const isFirstMoved = breakBefore(body, opener, first.first, '') !== undefined;
  const indent = isFirstMoved
    ? openerIndent + body.indentUnit
    : body.indentAt(body.startOf(first.first));
  const edits: TextEdit[] = [];
  let previous = opener;
  for (const statement of statements) {
    const edit = breakBefore(body, previous, statement.first, indent);
    if (edit !== undefined) {
      edits.push(edit);
    }
    previous = statement.semicolon ?? statement.last;
  }
  const closer = breakBefore(body, previous, previous + 1, openerIndent);
  return closer === undefined ? edits : [...edits, closer];
}

/** `previous` and `next` are neighbours; a comment between them stays where it is. */
function breakBefore(
  body: RoutineBody,
  previous: number,
  next: number,
  indent: string,
): TextEdit | undefined {
  const start = body.endOf(previous);
  const end = body.startOf(next);
  // A comment on the line may belong to any of the statements.
  return body.isSameLine(previous, next) && !body.hasCommentOnLine(previous)
    ? { start, end, text: body.newLine + indent }
    : undefined;
}

/** Removes the statement with its `;` and the white space before it. */
function removeStatement(body: RoutineBody, statement: Statement): TextEdit | undefined {
  const first = Math.min(statement.first, statement.semicolon ?? statement.first);
  const last = statement.semicolon ?? statement.last;
  const start = body.endOf(first - 1);
  const end = body.endOf(last);
  const isCommented =
    body.hasComment(start, end) ||
    body.comments.some(
      ({ span }) => span.start.offset >= end && span.start.line === body.token(last).span.end.line,
    );
  return isCommented ? undefined : { start, end, text: '' };
}
