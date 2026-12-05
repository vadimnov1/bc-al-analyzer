import type { RoutineBody } from '../statements/routine-body';
import type { StatementParts } from '../statements/statement';

/** In the order in which they are tried. */
export const RULE_IDS = [
  'redundantStatements',
  'oneStatementPerLine',
  'booleanComparison',
  'negatedComparison',
  'continueInLoop',
  'unnecessaryBeginEnd',
  'returnCondition',
  'ifChainToCase',
  'unnecessaryElse',
  'earlyExitLoop',
  'earlyExit',
] as const;

export type RuleId = (typeof RULE_IDS)[number];

/** Replaces `start` to `end`, offsets into the text the rule was given. */
export interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** What the rules need to know about the routine beyond its body. Names are lower-case. */
export interface RoutineFacts {
  /** `exit;` does the same as reaching the end. */
  readonly canExit: boolean;
  readonly returnsBoolean: boolean;
  /** `Error` is the built-in method, outside of `with`. */
  readonly hasBuiltInError: boolean;
  /** `continue` is the statement, outside of `with`. */
  readonly hasContinueStatement: boolean;
  /** Variables of type Text or Label. */
  readonly textNames: ReadonlySet<string>;
  readonly variantNames: ReadonlySet<string>;
  /** Variables of simple types, which have no side effects when read. */
  readonly simpleNames: ReadonlySet<string>;
}

export interface RuleContext {
  readonly body: RoutineBody;
  readonly parts: StatementParts;
  readonly facts: RoutineFacts;
}

/** Edits that belong together. No other change may touch `start` to `end` at the same time. */
export interface EditGroup {
  readonly start: number;
  readonly end: number;
  readonly edits: ReadonlyArray<TextEdit>;
}

/** Finds all places to change, outer ones first. The caller parses again afterwards. */
export type Rule = (context: RuleContext) => ReadonlyArray<EditGroup>;

/** One group for each edit that `find` returns. */
export function editsFor<T>(
  items: Iterable<T>,
  find: (item: T) => TextEdit | undefined,
): ReadonlyArray<EditGroup> {
  const groups: EditGroup[] = [];
  for (const item of items) {
    const edit = find(item);
    if (edit !== undefined) {
      groups.push({ start: edit.start, end: edit.end, edits: [edit] });
    }
  }
  return groups;
}
