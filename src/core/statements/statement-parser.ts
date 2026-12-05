import { tokenize } from '../lexer/lexer';
import type { Token } from '../lexer/token';
import { isKeywordToken, isPunctuationToken } from '../parser/token-stream';
import { RoutineBody } from './routine-body';
import type { BlockStatement, CaseBranch, Statement, TokenRange } from './statement';

export type BodyProblem = 'preprocessor' | 'syntax';

const MAX_DEPTH = 100;
const STATEMENT_END = ['end', 'else', 'until'];

/** Thrown and caught inside this module only. */
class SyntaxProblem extends Error {}

/** Parses `begin ... end` strictly: a body that is not understood completely is not changed. */
export function parseRoutineBody(text: string): RoutineBody | BodyProblem {
  const all = tokenize(text);
  if (all.some(({ kind }) => kind === 'directive')) {
    return 'preprocessor';
  }
  if (all.some(({ isTerminated }) => !isTerminated)) {
    return 'syntax';
  }
  const tokens = all.filter(({ kind }) => kind !== 'comment');
  const comments = all.filter(({ kind }) => kind === 'comment');
  try {
    return new RoutineBody(text, tokens, comments, new StatementParser(tokens).parseBody());
  } catch (error) {
    if (error instanceof SyntaxProblem) {
      return 'syntax';
    }
    throw error;
  }
}

class StatementParser {
  private index = 0;
  private depth = 0;

  constructor(private readonly tokens: ReadonlyArray<Token>) {}

  parseBody(): BlockStatement {
    if (!this.isKeyword('begin')) {
      throw new SyntaxProblem();
    }
    const body = this.parseBlock();
    this.takePunctuation(';');
    if (this.current.kind !== 'endOfFile') {
      throw new SyntaxProblem();
    }
    return body;
  }

  private parseStatement(): Statement {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) {
      throw new SyntaxProblem();
    }
    const statement = this.parseByKeyword();
    this.depth -= 1;
    return statement;
  }

  private parseByKeyword(): Statement {
    const first = this.index;
    if (this.isPunctuation(';') || this.isKeyword(...STATEMENT_END)) {
      return { kind: 'empty', first, last: first - 1 };
    }
    if (this.isKeyword('begin')) {
      return this.parseBlock();
    }
    if (this.isKeyword('if')) {
      return this.parseIf();
    }
    if (this.isKeyword('case')) {
      return this.parseCase();
    }
    if (this.isKeyword('repeat')) {
      return this.parseRepeat();
    }
    if (this.isKeyword('while', 'for', 'foreach', 'with')) {
      const kind = this.isKeyword('with') ? 'with' : 'loop';
      this.index += 1;
      this.parseExpressionUntil('do');
      const body = this.parseStatement();
      return { kind, first, last: this.index - 1, body };
    }
    if (this.isKeyword('asserterror')) {
      this.index += 1;
      const body = this.parseStatement();
      return { kind: 'asserterror', first, last: this.index - 1, body };
    }
    return this.isKeyword('exit') ? this.parseExit() : this.parseSimple();
  }

  private parseBlock(): BlockStatement {
    const first = this.index;
    this.index += 1;
    const statements = this.parseList('end');
    return { kind: 'block', first, last: this.take('end'), statements };
  }

  private parseRepeat(): Statement {
    const first = this.index;
    this.index += 1;
    const statements = this.parseList('until');
    this.take('until');
    this.parseSimpleExpression();
    return { kind: 'repeat', first, last: this.index - 1, statements };
  }

  private parseIf(): Statement {
    const first = this.index;
    this.index += 1;
    const condition = this.parseExpressionUntil('then');
    const then = this.parseStatement();
    if (!this.isKeyword('else')) {
      return { kind: 'if', first, last: this.index - 1, condition, then };
    }
    const elseIndex = this.take('else');
    const otherwise = this.parseStatement();
    return { kind: 'if', first, last: this.index - 1, condition, then, elseIndex, else: otherwise };
  }

  private parseCase(): Statement {
    const first = this.index;
    this.index += 1;
    this.parseExpressionUntil('of');
    const branches: CaseBranch[] = [];
    while (!this.isKeyword('else', 'end')) {
      const labels = this.parseLabels();
      const body = this.parseStatement();
      branches.push({ labels, body: this.withSemicolon(body) });
      if (this.isPunctuation(';')) {
        throw new SyntaxProblem();
      }
    }
    if (!this.isKeyword('else')) {
      return { kind: 'case', first, last: this.take('end'), branches, elseStatements: [] };
    }
    const elseIndex = this.take('else');
    const elseStatements = this.parseList('end');
    const last = this.take('end');
    return { kind: 'case', first, last, branches, elseIndex, elseStatements };
  }

  private parseExit(): Statement {
    const first = this.index;
    this.index += 1;
    if (!this.isPunctuation('(')) {
      return { kind: 'exit', first, last: first };
    }
    this.skipGroup();
    const value = { first: first + 2, last: this.index - 2 };
    const last = this.index - 1;
    return value.last < value.first
      ? { kind: 'exit', first, last }
      : { kind: 'exit', first, last, value };
  }

  private parseSimple(): Statement {
    const first = this.index;
    this.parseSimpleExpression();
    if (this.index === first) {
      throw new SyntaxProblem();
    }
    return { kind: 'simple', first, last: this.index - 1 };
  }

  private parseList(terminator: string): ReadonlyArray<Statement> {
    const statements: Statement[] = [];
    while (!this.isKeyword(terminator)) {
      const statement = this.withSemicolon(this.parseStatement());
      if (statement.kind !== 'empty' || statement.semicolon !== undefined) {
        statements.push(statement);
      }
      if (statement.semicolon === undefined && !this.isKeyword(terminator)) {
        throw new SyntaxProblem();
      }
    }
    return statements;
  }

  /** An empty statement in a list is its semicolon. */
  private withSemicolon(statement: Statement): Statement {
    const semicolon = this.index;
    return this.takePunctuation(';') ? { ...statement, semicolon } : statement;
  }

  private parseExpressionUntil(keyword: string): TokenRange {
    const first = this.index;
    while (!this.isKeyword(keyword)) {
      this.advanceInExpression();
    }
    const last = this.index - 1;
    this.index += 1;
    if (last < first) {
      throw new SyntaxProblem();
    }
    return { first, last };
  }

  private parseLabels(): TokenRange {
    const first = this.index;
    while (!this.isPunctuation(':')) {
      this.advanceInExpression();
    }
    const last = this.index - 1;
    this.index += 1;
    if (last < first) {
      throw new SyntaxProblem();
    }
    return { first, last };
  }

  private parseSimpleExpression(): void {
    while (
      !this.isPunctuation(';') &&
      !this.isKeyword(...STATEMENT_END) &&
      this.current.kind !== 'endOfFile'
    ) {
      this.advanceInExpression();
    }
  }

  private advanceInExpression(): void {
    const isStatementKeyword = this.isKeyword(
      ...STATEMENT_END,
      ...['begin', 'if', 'then', 'case', 'of', 'repeat', 'while', 'for', 'foreach', 'do', 'var'],
      ...['procedure', 'trigger', 'exit'],
    );
    if (
      isStatementKeyword ||
      this.isPunctuation(';', '{', '}', ')', ']') ||
      this.current.kind === 'endOfFile'
    ) {
      throw new SyntaxProblem();
    }
    if (this.isPunctuation('(', '[')) {
      this.skipGroup();
    } else {
      this.index += 1;
    }
  }

  /** Skips a balanced `(...)` or `[...]`. */
  private skipGroup(): void {
    const closers: string[] = [];
    do {
      if (this.isPunctuation('(')) {
        closers.push(')');
      } else if (this.isPunctuation('[')) {
        closers.push(']');
      } else if (this.isPunctuation(')', ']')) {
        if (closers.pop() !== this.current.text) {
          throw new SyntaxProblem();
        }
      } else if (this.isPunctuation(';', '{', '}') || this.current.kind === 'endOfFile') {
        throw new SyntaxProblem();
      }
      this.index += 1;
    } while (closers.length > 0);
  }

  private take(keyword: string): number {
    if (!this.isKeyword(keyword)) {
      throw new SyntaxProblem();
    }
    this.index += 1;
    return this.index - 1;
  }

  private takePunctuation(text: string): boolean {
    const isPresent = this.isPunctuation(text);
    this.index += isPresent ? 1 : 0;
    return isPresent;
  }

  /** A word after `.` or `::` is a member name, not a keyword. */
  private isKeyword(...keywords: ReadonlyArray<string>): boolean {
    const previous = this.tokens[this.index - 1];
    const isMember = previous !== undefined && isPunctuationToken(previous, '.', '::');
    return !isMember && isKeywordToken(this.current, ...keywords);
  }

  private isPunctuation(...texts: ReadonlyArray<string>): boolean {
    return isPunctuationToken(this.current, ...texts);
  }

  private get current(): Token {
    const token = this.tokens[this.index] ?? this.tokens.at(-1);
    if (token === undefined) {
      throw new SyntaxProblem();
    }
    return token;
  }
}
