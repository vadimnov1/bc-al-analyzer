import { isOperand, singleComparison } from '../../statements/expression';
import type { RoutineBody } from '../../statements/routine-body';
import type { IfStatement, Statement, TokenRange } from '../../statements/statement';
import type { Rule, TextEdit } from '../rule';
import { editsFor } from '../rule';

const MIN_BRANCHES = 3;

interface Branch {
  readonly name: string;
  readonly value: string;
  /** Equal for equal constants. */
  readonly key: string;
  readonly body: Statement;
}

/** `if X = 1 then A else if X = 2 then B else if X = 3 then C` becomes `case X of`. */
export const ifChainToCase: Rule = ({ body, parts, facts }) =>
  editsFor(parts.all, (statement) =>
    statement.kind === 'if' ? toCase(body, statement, facts.simpleNames) : undefined,
  );

function toCase(
  body: RoutineBody,
  statement: IfStatement,
  simpleNames: ReadonlySet<string>,
): TextEdit | undefined {
  const branches: Branch[] = [];
  let rest: Statement | undefined = statement;
  while (rest?.kind === 'if') {
    const branch = toBranch(body, rest);
    if (branch === undefined) {
      break;
    }
    const [known = branch] = branches;
    if (known.name !== branch.name) {
      break;
    }
    branches.push(branch);
    rest = rest.else;
  }
  const [first] = branches;
  const values = new Set(branches.map(({ key }) => key));
  const bodies = [...branches.map((branch) => branch.body), ...(rest ? [rest] : [])];
  const start = body.startOf(statement.first);
  const end = body.endOf(statement.last);
  if (
    first === undefined ||
    branches.length < MIN_BRANCHES ||
    values.size < branches.length ||
    !simpleNames.has(first.name) ||
    bodies.some(({ kind }) => kind === 'empty') ||
    body.hasComment(start, end)
  ) {
    return undefined;
  }
  return { start, end, text: caseText(body, statement, branches, rest) };
}

function toBranch(body: RoutineBody, statement: IfStatement): Branch | undefined {
  const { condition, then } = statement;
  const operator = singleComparison(body, condition);
  if (operator?.text !== '=' || operator.first !== condition.first + 1) {
    return undefined;
  }
  const value = { first: operator.last + 1, last: condition.last };
  const isNumber = value.first === value.last && body.token(value.first).kind === 'number';
  const isMember =
    isOperand(body, value) && value.last >= 2 && body.token(value.last - 1).text === '::';
  return isNumber || isMember
    ? {
        name: body.token(condition.first).text.toLowerCase(),
        value: body.textOf(value),
        key: keyOf(body, value),
        body: then,
      }
    : undefined;
}

function keyOf(body: RoutineBody, { first, last }: TokenRange): string {
  if (first === last) {
    return String(Number(body.token(first).text));
  }
  return body.tokens
    .slice(first, last + 1)
    .map(({ text }) => text.toLowerCase())
    .join(' ');
}

function caseText(
  body: RoutineBody,
  statement: IfStatement,
  branches: ReadonlyArray<Branch>,
  otherwise: Statement | undefined,
): string {
  const indent = body.indentAt(body.startOf(statement.first));
  const labelIndent = indent + body.indentUnit;
  const bodyIndent = labelIndent + body.indentUnit;
  const bodyLine = ({ first, last }: Statement): string => {
    const start = body.startOf(first);
    const text = body.reindent(start, body.endOf(last), body.indentAt(start), bodyIndent);
    return `${bodyIndent}${text};`;
  };
  const name = body.textOf({ first: statement.condition.first, last: statement.condition.first });
  return [
    `case ${name} of`,
    ...branches.flatMap((branch) => [`${labelIndent}${branch.value}:`, bodyLine(branch.body)]),
    ...(otherwise === undefined ? [] : [`${labelIndent}else`, bodyLine(otherwise)]),
    `${indent}end`,
  ].join(body.newLine);
}
