import { isPunctuationToken } from '../../../src/core/parser/token-stream';
import type { RoutineBody } from '../../../src/core/statements/routine-body';
import { parseRoutineBody } from '../../../src/core/statements/statement-parser';
import type { Statement, TokenRange } from '../../../src/core/statements/statement';

/** What ended a list of statements early. */
type Signal = 'exit' | 'continue' | 'stop' | undefined;

/** Endless loops are cut here; every loop condition logs something. */
const MAX_LOG = 80;

/**
 * Runs a routine body and returns everything it does in order. Calls are logged; each call that is
 * used as a value takes the next answer. Two bodies that behave alike give the same trace.
 */
export function trace(text: string, answers: ReadonlyArray<number>): ReadonlyArray<string> {
  const body = parseRoutineBody(text);
  if (typeof body === 'string') {
    throw new Error(`${body}:\n${text}`);
  }
  return new Interpreter(body, answers).run();
}

class Interpreter {
  private readonly log: string[] = [];
  private answer = 0;

  constructor(
    private readonly body: RoutineBody,
    private readonly answers: ReadonlyArray<number>,
  ) {}

  run(): ReadonlyArray<string> {
    // Without a value, `exit` and reaching the end are the same.
    this.runList(this.body.root.statements);
    return this.log.slice(0, MAX_LOG);
  }

  private runList(statements: ReadonlyArray<Statement>): Signal {
    for (const statement of statements) {
      const signal = this.runStatement(statement);
      if (signal !== undefined) {
        return signal;
      }
    }
    return undefined;
  }

  private runStatement(statement: Statement): Signal {
    if (this.log.length > MAX_LOG) {
      return 'stop';
    }
    switch (statement.kind) {
      case 'empty':
        return undefined;
      case 'block':
        return this.runList(statement.statements);
      case 'if': {
        const branch = this.evaluate(statement.condition) ? statement.then : statement.else;
        return branch && this.runStatement(branch);
      }
      case 'repeat':
        return this.runRepeat(statement.statements, statement.last);
      case 'loop':
        return this.runWhile(statement.first, statement.body);
      case 'case':
        return this.runCase(statement);
      case 'exit':
        this.log.push(
          ...(statement.value ? [`exit ${String(this.evaluate(statement.value))}`] : []),
        );
        return 'exit';
      case 'simple':
        return this.runSimple(statement);
      case 'with':
        return this.runStatement(statement.body);
      case 'asserterror':
        throw new Error('not supported');
    }
  }

  private runSimple(statement: Statement): Signal {
    const text = this.body.textOf(statement);
    if (/^continue$/i.test(text)) {
      return 'continue';
    }
    this.log.push(text);
    return /^error\(/i.test(text) ? 'exit' : undefined;
  }

  private runRepeat(statements: ReadonlyArray<Statement>, last: number): Signal {
    let until = last;
    while (!this.body.isKeyword(until, 'until')) {
      until -= 1;
    }
    for (;;) {
      const signal = this.runList(statements);
      if (signal === 'exit' || signal === 'stop') {
        return signal;
      }
      const isDone = this.evaluate({ first: until + 1, last }) === 1;
      if (isDone || this.log.length > MAX_LOG) {
        return isDone ? undefined : 'stop';
      }
    }
  }

  private runWhile(first: number, loopBody: Statement): Signal {
    const condition = { first: first + 1, last: loopBody.first - 2 };
    while (this.evaluate(condition)) {
      const signal = this.log.length > MAX_LOG ? 'stop' : this.runStatement(loopBody);
      if (signal === 'exit' || signal === 'stop') {
        return signal;
      }
    }
    return undefined;
  }

  private runCase(statement: Extract<Statement, { kind: 'case' }>): Signal {
    const subject = this.body.textOf({ first: statement.first + 1, last: statement.first + 1 });
    const branch = statement.branches.find(
      ({ labels }) => this.variable(subject) === Number(this.body.textOf(labels)),
    );
    return branch ? this.runStatement(branch.body) : this.runList(statement.elseStatements);
  }

  /** Comparisons bind weaker than `and` and `or`, as in AL; all operands are evaluated. */
  private evaluate(range: TokenRange): number {
    const parser = new ExpressionRun(this.body, range, (name, isCall) =>
      isCall ? this.call(name) : this.variable(name),
    );
    return parser.run();
  }

  private call(name: string): number {
    const value = this.answers[this.answer % this.answers.length] ?? 0;
    this.answer += 1;
    this.log.push(`${name}() = ${String(value)}`);
    return value;
  }

  /** Variables never change, so reading them leaves no trace. */
  private variable(name: string): number {
    if (/^true$/i.test(name)) {
      return 1;
    }
    return name === 'X' ? (this.answers[0] ?? 0) + (this.answers[1] ?? 0) * 2 : Number(name) || 0;
  }
}

class ExpressionRun {
  private index: number;

  constructor(
    private readonly body: RoutineBody,
    private readonly range: TokenRange,
    private readonly read: (name: string, isCall: boolean) => number,
  ) {
    this.index = range.first;
  }

  run(): number {
    const value = this.comparison();
    if (this.index !== this.range.last + 1) {
      throw new Error(`not understood: ${this.body.textOf(this.range)}`);
    }
    return value;
  }

  private comparison(): number {
    const left = this.binary();
    const operator = this.comparisonOperator();
    if (operator === '') {
      return left;
    }
    const right = this.binary();
    const results: Readonly<Record<string, boolean>> = {
      '=': left === right,
      '<>': left !== right,
      '<': left < right,
      '>=': left >= right,
      '>': left > right,
      '<=': left <= right,
    };
    return results[operator] === true ? 1 : 0;
  }

  private comparisonOperator(): string {
    let operator = '';
    while (isPunctuationToken(this.body.token(this.index), '<', '>', '=')) {
      operator += this.body.token(this.index).text;
      this.index += 1;
    }
    return operator;
  }

  private binary(): number {
    let left = this.unary();
    while (this.index <= this.range.last && this.body.isKeyword(this.index, 'and', 'or')) {
      const isAnd = this.body.isKeyword(this.index, 'and');
      this.index += 1;
      const right = this.unary();
      left = isAnd ? Math.min(left, right) : Math.max(left, right);
    }
    return left;
  }

  private unary(): number {
    if (this.body.isKeyword(this.index, 'not')) {
      this.index += 1;
      return this.unary() === 0 ? 1 : 0;
    }
    if (isPunctuationToken(this.body.token(this.index), '(')) {
      this.index += 1;
      const value = this.comparison();
      this.index += 1;
      return value;
    }
    const name = this.body.token(this.index).text;
    const isCall = isPunctuationToken(this.body.token(this.index + 1), '(');
    this.index += isCall ? 3 : 1;
    return this.read(name, isCall);
  }
}
