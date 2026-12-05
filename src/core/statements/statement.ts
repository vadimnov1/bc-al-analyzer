/** Inclusive indexes into the code tokens of a `RoutineBody`. Empty when `last < first`. */
export interface TokenRange {
  readonly first: number;
  readonly last: number;
}

interface StatementBase extends TokenRange {
  /** Index of the `;` after the statement. Not part of the range. */
  readonly semicolon?: number;
}

export interface BlockStatement extends StatementBase {
  readonly kind: 'block';
  readonly statements: ReadonlyArray<Statement>;
}

export interface IfStatement extends StatementBase {
  readonly kind: 'if';
  readonly condition: TokenRange;
  readonly then: Statement;
  readonly elseIndex?: number;
  readonly else?: Statement;
}

export interface CaseBranch {
  readonly labels: TokenRange;
  readonly body: Statement;
}

export interface CaseStatement extends StatementBase {
  readonly kind: 'case';
  readonly branches: ReadonlyArray<CaseBranch>;
  readonly elseIndex?: number;
  readonly elseStatements: ReadonlyArray<Statement>;
}

export interface LoopStatement extends StatementBase {
  readonly kind: 'loop' | 'with' | 'asserterror';
  readonly body: Statement;
}

export interface RepeatStatement extends StatementBase {
  readonly kind: 'repeat';
  readonly statements: ReadonlyArray<Statement>;
}

export interface ExitStatement extends StatementBase {
  readonly kind: 'exit';
  /** Absent for `exit` and `exit()`. */
  readonly value?: TokenRange;
}

export interface LeafStatement extends StatementBase {
  readonly kind: 'simple' | 'empty';
}

export type Statement =
  | BlockStatement
  | IfStatement
  | CaseStatement
  | LoopStatement
  | RepeatStatement
  | ExitStatement
  | LeafStatement;

/** A list of statements, such as the body of a block, with what it belongs to. */
export interface StatementList {
  readonly owner: 'routine' | 'block' | 'loop' | 'caseElse';
  readonly statements: ReadonlyArray<Statement>;
}

/** A place for exactly one statement, such as the one after `then`. */
export interface StatementSlot {
  readonly body: Statement;
  /** First token of the construct that has the slot; its line sets the indentation. */
  readonly ownerFirst: number;
}

export interface StatementParts {
  readonly lists: ReadonlyArray<StatementList>;
  readonly slots: ReadonlyArray<StatementSlot>;
  readonly all: ReadonlyArray<Statement>;
  /** In the body of a `with`, where names can belong to the record. */
  readonly isInWith: (statement: Statement) => boolean;
}

/** Every statement under `root`, outer ones first. */
export function collectParts(root: BlockStatement): StatementParts {
  const lists: StatementList[] = [{ owner: 'routine', statements: root.statements }];
  const slots: StatementSlot[] = [];
  const all: Statement[] = [];
  const loopBodies = new Set<Statement>();
  const queue: Statement[] = [...root.statements];
  for (const statement of queue) {
    all.push(statement);
    for (const slot of slotsOf(statement)) {
      slots.push(slot);
      queue.push(slot.body);
      if (statement.kind === 'loop') {
        loopBodies.add(slot.body);
      }
    }
    const list = listOf(statement, loopBodies.has(statement));
    if (list !== undefined) {
      lists.push(list);
      for (const child of list.statements) {
        queue.push(child);
      }
    }
  }
  const withs = all.filter(({ kind }) => kind === 'with');
  const isInWith = ({ first }: Statement): boolean =>
    withs.some((outer) => outer.first < first && first <= outer.last);
  return { lists, slots, all, isInWith };
}

function slotsOf(statement: Statement): ReadonlyArray<StatementSlot> {
  const ownerFirst = statement.first;
  if (statement.kind === 'if') {
    return [statement.then, statement.else]
      .filter((body) => body !== undefined)
      .map((body) => ({ body, ownerFirst }));
  }
  if (statement.kind === 'case') {
    return statement.branches.map(({ labels, body }) => ({ body, ownerFirst: labels.first }));
  }
  return 'body' in statement ? [{ body: statement.body, ownerFirst }] : [];
}

function listOf(statement: Statement, isLoopBody: boolean): StatementList | undefined {
  if (statement.kind === 'block') {
    return { owner: isLoopBody ? 'loop' : 'block', statements: statement.statements };
  }
  if (statement.kind === 'repeat') {
    return { owner: 'loop', statements: statement.statements };
  }
  if (statement.kind === 'case') {
    return { owner: 'caseElse', statements: statement.elseStatements };
  }
  return undefined;
}
