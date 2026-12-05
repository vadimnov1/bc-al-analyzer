import type { AlFile, AlObject, Routine, VariableDecl } from '../model/al-file';
import type { Span } from '../model/position';
import type { BodyProblem } from '../statements/statement-parser';
import { parseRoutineBody } from '../statements/statement-parser';
import { collectParts } from '../statements/statement';
import { equalsIgnoreCase } from '../text/equals-ignore-case';
import type { EditGroup, RoutineFacts, Rule, RuleId, TextEdit } from './rule';
import { RULE_IDS } from './rule';
import { hasSameComments, hasSameContent } from './same-content';
import { unnecessaryBeginEnd, unnecessaryElse } from './rules/branches';
import { booleanComparison, negatedComparison, returnCondition } from './rules/conditions';
import { continueInLoop, earlyExit, earlyExitLoop } from './rules/guards';
import { ifChainToCase } from './rules/if-chain-to-case';
import { oneStatementPerLine, redundantStatements } from './rules/layout';

export type ReadabilityScope = 'routine' | 'object';

export interface ReadabilityOptions {
  /** `runtime` of app.json. `continue` needs 15. Absent when unknown. */
  readonly runtime?: number;
  readonly useContinue: boolean;
  readonly ifChainToCase: boolean;
}

export interface SkippedRoutine {
  readonly name: string;
  readonly reason: BodyProblem | 'tooComplex';
}

export interface ReadabilityPlan {
  /** Name of the routine or object; absent when there is none at the offset. */
  readonly target?: string;
  /** Edits of the whole text. They do not overlap and are in order. */
  readonly edits: ReadonlyArray<TextEdit>;
  readonly applied: ReadonlyMap<RuleId, number>;
  readonly skipped: ReadonlyArray<SkippedRoutine>;
}

const RULES: Readonly<Record<RuleId, Rule>> = {
  redundantStatements,
  oneStatementPerLine,
  booleanComparison,
  negatedComparison,
  continueInLoop,
  unnecessaryBeginEnd,
  returnCondition,
  ifChainToCase,
  unnecessaryElse,
  earlyExitLoop,
  earlyExit,
};

const CONTINUE_RUNTIME = 15;
/** Steps grow with the nesting, not with the length, so real code needs a few dozen. */
const MAX_STEPS = 300;
const SIMPLE_TYPES = ['Integer', 'BigInteger', 'Option', 'Enum', 'Boolean'];
const TEXT_TYPES = ['Text', 'Label', 'TextConst', 'Code'];

/** Plans the changes for the routine or object at `offset`. `file` is the parsed `source`. */
export function improveReadability(
  source: string,
  file: AlFile,
  target: ReadabilityTarget | undefined,
  options: ReadabilityOptions,
): ReadabilityPlan {
  const object = target && file.objects[target.objectIndex];
  const routines = targetRoutines(object, target);
  const applied = new Map<RuleId, number>();
  const skipped: SkippedRoutine[] = [];
  const edits: TextEdit[] = [];
  const rules = enabledRules(options);
  for (const routine of routines) {
    if (object === undefined || routine.bodyOffset === undefined) {
      continue;
    }
    const start = withIndent(source, routine.bodyOffset);
    const end = routine.span.end.offset;
    const text = source.slice(start, end);
    const result = improveBody(text, factsOf(object, routine), rules, applied);
    if (typeof result !== 'string') {
      skipped.push({ name: routine.name, reason: result.problem });
    } else if (result !== text) {
      edits.push({ start, end, text: result });
    }
  }
  const found = routines.length > 0 || (object !== undefined && target?.routineIndex === undefined);
  return {
    ...(found && target !== undefined ? { target: target.name } : {}),
    edits: sorted(edits),
    applied,
    skipped,
  };
}

/** What to improve. Unlike an offset, it stays valid when the code is formatted. */
export interface ReadabilityTarget {
  readonly objectIndex: number;
  /** Absent for the whole object. */
  readonly routineIndex?: number;
  readonly name: string;
}

export function findTarget(
  file: AlFile,
  offset: number,
  scope: ReadabilityScope,
): ReadabilityTarget | undefined {
  const objectIndex = file.objects.findIndex((object) => contains(object, offset));
  const object = file.objects[objectIndex];
  if (object === undefined || scope === 'object') {
    return object && { objectIndex, name: object.name };
  }
  const routineIndex = object.routines.findIndex((routine) => contains(routine, offset));
  const routine = object.routines[routineIndex];
  return routine && { objectIndex, routineIndex, name: routine.name };
}

/** The span of the target, or none when it is gone or another one is in its place. */
export function spanOfTarget(file: AlFile, target: ReadabilityTarget): Span | undefined {
  const object = file.objects[target.objectIndex];
  if (target.routineIndex === undefined) {
    return object?.name === target.name ? object.span : undefined;
  }
  const routine = object?.routines[target.routineIndex];
  return routine?.name === target.name ? routine.span : undefined;
}

export interface FileReadabilityPlan extends ReadabilityPlan {
  /** Indexes of the objects that the edits change, in order. */
  readonly changedObjects: ReadonlyArray<number>;
}

/** Plans the changes for every object of the file. */
export function improveFileReadability(
  source: string,
  file: AlFile,
  options: ReadabilityOptions,
): FileReadabilityPlan {
  const applied = new Map<RuleId, number>();
  const skipped: SkippedRoutine[] = [];
  const edits: TextEdit[] = [];
  const changedObjects: number[] = [];
  file.objects.forEach((object, objectIndex) => {
    const plan = improveReadability(source, file, { objectIndex, name: object.name }, options);
    if (plan.edits.length > 0) {
      changedObjects.push(objectIndex);
    }
    edits.push(...plan.edits);
    skipped.push(...plan.skipped);
    for (const [rule, count] of plan.applied) {
      applied.set(rule, (applied.get(rule) ?? 0) + count);
    }
  });
  return { edits: sorted(edits), applied, skipped, changedObjects };
}

/** None when the target is gone, or another one is in its place. */
function targetRoutines(
  object: AlObject | undefined,
  target: ReadabilityTarget | undefined,
): ReadonlyArray<Routine> {
  if (object === undefined || target === undefined) {
    return [];
  }
  if (target.routineIndex === undefined) {
    return object.name === target.name ? object.routines : [];
  }
  const routine = object.routines[target.routineIndex];
  return routine?.name === target.name ? [routine] : [];
}

/** The text with the edits applied. */
export function applyEdits(source: string, edits: ReadonlyArray<TextEdit>): string {
  return edits.reduceRight(
    (text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end),
    source,
  );
}

/**
 * Unqualified names can belong to a record whose table is in another file, so a procedure of that
 * table can hide `Error` and `continue`.
 */
function canSeeOtherNames(object: AlObject): boolean {
  return (
    object.source !== undefined ||
    object.tableNo !== undefined ||
    ['tableextension', 'pageextension', 'report', 'reportextension', 'xmlport'].includes(
      object.kind,
    )
  );
}

/** Includes the white space before `begin`, which the indentation of the body is based on. */
function withIndent(source: string, offset: number): number {
  const lineStart = source.lastIndexOf('\n', offset - 1) + 1;
  return source.slice(lineStart, offset).trim() === '' ? lineStart : offset;
}

function improveBody(
  original: string,
  facts: RoutineFacts,
  rules: ReadonlyArray<RuleId>,
  applied: Map<RuleId, number>,
): string | { readonly problem: SkippedRoutine['reason'] } {
  const counts = new Map<RuleId, number>();
  let body = parseRoutineBody(original);
  for (let count = 0; count < MAX_STEPS; count += 1) {
    if (typeof body === 'string') {
      return { problem: body };
    }
    const context = { body, parts: collectParts(body.root), facts };
    const step = nextStep(rules, (id) => RULES[id](context));
    if (step === undefined) {
      for (const [id, total] of counts) {
        applied.set(id, (applied.get(id) ?? 0) + total);
      }
      return body.text;
    }
    counts.set(step.id, (counts.get(step.id) ?? 0) + step.groups.length);
    const edits = sorted(step.groups.flatMap((group) => group.edits));
    const next = parseRoutineBody(applyEdits(body.text, edits));
    const isSame = step.id === 'ifChainToCase' ? hasSameComments : hasSameContent;
    if (typeof next === 'string' || !isSame(body, next)) {
      return { problem: 'syntax' };
    }
    body = next;
  }
  return { problem: 'tooComplex' };
}

/** The first rule that has something to do, with all its changes that do not touch each other. */
function nextStep(
  rules: ReadonlyArray<RuleId>,
  find: (id: RuleId) => ReadonlyArray<EditGroup>,
): { readonly id: RuleId; readonly groups: ReadonlyArray<EditGroup> } | undefined {
  for (const id of rules) {
    const groups = sorted(find(id));
    if (groups.length > 0) {
      let end = -1;
      const independent = groups.filter((group) => {
        const isFree = group.start >= end;
        end = isFree ? group.end : end;
        return isFree;
      });
      return { id, groups: independent };
    }
  }
  return undefined;
}

function sorted<T extends { readonly start: number }>(items: ReadonlyArray<T>): ReadonlyArray<T> {
  return [...items].sort((left, right) => left.start - right.start);
}

function enabledRules(options: ReadabilityOptions): ReadonlyArray<RuleId> {
  const canContinue = options.useContinue && (options.runtime ?? 0) >= CONTINUE_RUNTIME;
  return RULE_IDS.filter(
    (id) =>
      (id !== 'continueInLoop' || canContinue) && (id !== 'ifChainToCase' || options.ifChainToCase),
  );
}

function factsOf(object: AlObject, routine: Routine): RoutineFacts {
  const { returnType, returnValues } = routine;
  // Locals hide globals of the same name.
  const variables = new Map<string, VariableDecl>();
  const declared = [object.globals, routine.parameters, returnValues, routine.locals];
  for (const variable of declared.flat()) {
    variables.set(variable.name.toLowerCase(), variable);
  }
  const namesOf = (types: ReadonlyArray<string>): ReadonlySet<string> =>
    new Set(
      [...variables]
        .filter(
          ([, { type }]) =>
            type.arrayDims === undefined && types.some((name) => equalsIgnoreCase(name, type.name)),
        )
        .map(([name]) => name),
    );
  return {
    // For a named return value Microsoft does not say what `exit;` returns. What a trigger
    // returns without `exit(...)` is up to the platform.
    canExit:
      returnValues.length === 0 && (routine.kind === 'procedure' || returnType === undefined),
    returnsBoolean:
      returnType !== undefined &&
      returnType.arrayDims === undefined &&
      equalsIgnoreCase(returnType.name, 'Boolean'),
    hasBuiltInError:
      !canSeeOtherNames(object) &&
      object.routines.every(({ name }) => !equalsIgnoreCase(name, 'Error')),
    hasContinueStatement:
      !canSeeOtherNames(object) &&
      !variables.has('continue') &&
      object.routines.every(({ name }) => !equalsIgnoreCase(name, 'Continue')),
    textNames: namesOf(TEXT_TYPES),
    variantNames: namesOf(['Variant']),
    simpleNames: namesOf(SIMPLE_TYPES),
  };
}

function contains({ span }: { readonly span: AlObject['span'] }, offset: number): boolean {
  return span.start.offset <= offset && offset <= span.end.offset;
}
