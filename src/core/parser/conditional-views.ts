import type { Token } from '../lexer/token';
import type { PreprocessorExpression } from './preprocessor-expression';
import { parsePreprocessorExpression } from './preprocessor-expression';

/** A code token and whether it is inside an `#if` region. */
export interface CodeToken {
  readonly token: Token;
  readonly isConditional: boolean;
}

/**
 * The file as the compiler sees it for one set of preprocessor symbols. Parsing views instead of
 * the raw text means that code split over `#if` branches is always well-formed.
 */
export interface View {
  readonly tokens: ReadonlyArray<CodeToken>;
  /** False when no set of symbols gives this view; it exists only to reach a branch. */
  readonly isReachable: boolean;
}

interface Branch {
  readonly index: number;
  readonly parent: Branch | undefined;
  /** The branch before it in the same `#if` ... `#endif`. */
  readonly previous: Branch | undefined;
  readonly kind: 'condition' | 'else';
  /** Undefined for `else`, and when the condition is malformed. */
  readonly condition: PreprocessorExpression | undefined;
}

interface Constraint {
  readonly condition: PreprocessorExpression;
  readonly expected: boolean;
}

type Symbols = ReadonlyMap<string, boolean>;

interface SourceToken {
  readonly token: Token;
  readonly branch: Branch | undefined;
}

// Limits for absurd input. Real files have a handful of branches and two or three views.
const MAX_BRANCHES = 1000;
const MAX_VIEWS = 16;
const MAX_FREE_SYMBOLS = 6;
const MAX_CONSTRAINTS = 32;

/** Views that together contain every branch. Always at least one. */
export function buildViews(tokens: ReadonlyArray<Token>): ReadonlyArray<View> {
  const { source, branches } = readBranches(tokens);
  if (branches.length === 0 || branches.length > MAX_BRANCHES) {
    return [toView(source, () => true, true)];
  }
  const views: View[] = [];
  const uncovered = new Set(branches);
  const addView = (selected: ReadonlyArray<boolean>, isReachable: boolean): void => {
    for (const branch of uncovered) {
      if (selected[branch.index] === true) {
        uncovered.delete(branch);
      }
    }
    views.push(toView(source, (branch) => selected[branch.index] === true, isReachable));
  };
  const unreachable: Branch[] = [];
  let [next] = uncovered;
  while (next !== undefined && views.length < MAX_VIEWS) {
    const symbols = satisfy(next, new Map());
    if (symbols === undefined) {
      unreachable.push(next);
      uncovered.delete(next);
    } else {
      addView(select(branches, coverMore(uncovered, symbols)), true);
    }
    [next] = uncovered;
  }
  for (const branch of unreachable) {
    if (views.length < MAX_VIEWS) {
      addView(select(branches, new Map(), pathTo(branch)), false);
    }
  }
  if (views.length >= MAX_VIEWS) {
    views.push(toView(source, () => true, false));
  }
  return views;
}

function readBranches(tokens: ReadonlyArray<Token>): {
  source: ReadonlyArray<SourceToken>;
  branches: ReadonlyArray<Branch>;
} {
  const source: SourceToken[] = [];
  const branches: Branch[] = [];
  let current: Branch | undefined;
  const open = (
    kind: Branch['kind'],
    argument: string,
    parent: Branch | undefined,
    previous: Branch | undefined,
  ): Branch => {
    const condition = kind === 'else' ? undefined : parsePreprocessorExpression(argument);
    const branch = { index: branches.length, parent, previous, kind, condition };
    branches.push(branch);
    return branch;
  };
  for (const token of tokens) {
    const argument = token.directiveArgument ?? '';
    if (token.kind === 'directive') {
      if (token.text === 'if') {
        current = open('condition', argument, current, undefined);
      } else if (token.text === 'elif' && current !== undefined) {
        current = open('condition', argument, current.parent, current);
      } else if (token.text === 'else' && current !== undefined) {
        current = open('else', argument, current.parent, current);
      } else if (token.text === 'endif' && current !== undefined) {
        if (current.kind !== 'else') {
          // The missing `#else` is an empty branch, so that a view without the region exists.
          open('else', argument, current.parent, current);
        }
        current = current.parent;
      }
    } else if (token.kind !== 'comment') {
      const branch = token.kind === 'endOfFile' ? undefined : current;
      source.push({ token, branch });
    }
  }
  return { source, branches };
}

function toView(
  source: ReadonlyArray<SourceToken>,
  isSelected: (branch: Branch) => boolean,
  isReachable: boolean,
): View {
  const tokens = source
    .filter(({ branch }) => branch === undefined || isSelected(branch))
    .map(({ token, branch }) => ({ token, isConditional: branch !== undefined }));
  return { tokens, isReachable };
}

/** Which branches are active. `forced` branches win over their siblings. */
function select(
  branches: ReadonlyArray<Branch>,
  symbols: Symbols,
  forced: ReadonlySet<Branch> = new Set(),
): ReadonlyArray<boolean> {
  const selected: boolean[] = [];
  /** Whether this branch or one before it in the group was taken. */
  const isGroupTaken: boolean[] = [];
  const forcedGroups = new Set([...forced].map(firstOfGroup));
  for (const branch of branches) {
    const { index, parent, previous } = branch;
    const isParentSelected = parent === undefined || selected[parent.index] === true;
    const wasTaken = previous !== undefined && isGroupTaken[previous.index] === true;
    const isChosen =
      forcedGroups.size > 0 && forcedGroups.has(firstOfGroup(branch))
        ? forced.has(branch)
        : !wasTaken && isTrue(branch, symbols);
    selected[index] = isParentSelected && isChosen;
    isGroupTaken[index] = wasTaken || isChosen;
  }
  return selected;
}

function isTrue(branch: Branch, symbols: Symbols): boolean {
  return (
    branch.kind === 'else' ||
    (branch.condition?.evaluate((symbol) => symbols.get(symbol) ?? false) ?? false)
  );
}

function firstOfGroup(branch: Branch): Branch {
  let first = branch;
  while (first.previous !== undefined) {
    first = first.previous;
  }
  return first;
}

function pathTo(branch: Branch): ReadonlySet<Branch> {
  const path = new Set<Branch>();
  for (let step: Branch | undefined = branch; step !== undefined; step = step.parent) {
    path.add(step);
  }
  return path;
}

/** Fixes further symbols so that the view contains as many uncovered branches as possible. */
function coverMore(uncovered: ReadonlySet<Branch>, symbols: Symbols): Symbols {
  let result = symbols;
  for (const branch of uncovered) {
    result = satisfy(branch, result) ?? result;
  }
  return result;
}

/** Extends `symbols` so that the branch is active. */
function satisfy(branch: Branch, symbols: Symbols): Symbols | undefined {
  const constraints = constraintsOf(branch);
  if (constraints === undefined) {
    return undefined;
  }
  const free = new Set(constraints.flatMap(({ condition }) => [...condition.symbols]));
  for (const symbol of symbols.keys()) {
    free.delete(symbol);
  }
  if (free.size > MAX_FREE_SYMBOLS) {
    return undefined;
  }
  const names = [...free];
  for (let bits = 0; bits < 2 ** names.length; bits += 1) {
    const candidate = new Map(symbols);
    names.forEach((name, index) => candidate.set(name, Math.floor(bits / 2 ** index) % 2 === 1));
    const isSatisfied = constraints.every(
      ({ condition, expected }) =>
        condition.evaluate((symbol) => candidate.get(symbol) ?? false) === expected,
    );
    if (isSatisfied) {
      return candidate;
    }
  }
  return undefined;
}

/** Undefined when the branch cannot be reached through its conditions, or only in absurd input. */
function constraintsOf(branch: Branch): ReadonlyArray<Constraint> | undefined {
  const constraints: Constraint[] = [];
  for (let step: Branch | undefined = branch; step !== undefined; step = step.parent) {
    if (step.kind === 'condition') {
      if (step.condition === undefined) {
        return undefined;
      }
      constraints.push({ condition: step.condition, expected: true });
    }
    for (let before = step.previous; before !== undefined; before = before.previous) {
      if (before.kind === 'else') {
        return undefined;
      }
      if (before.condition !== undefined) {
        constraints.push({ condition: before.condition, expected: false });
      }
    }
    if (constraints.length > MAX_CONSTRAINTS) {
      return undefined;
    }
  }
  return constraints;
}
