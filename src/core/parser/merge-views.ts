import type {
  AlFile,
  AlObject,
  DataItem,
  ParseDiagnostic,
  Routine,
  TableSource,
  VariableDecl,
} from '../model/al-file';
import type { Span } from '../model/position';

/** What parsing one view gives, with the offsets that identify a node across views. */
export interface ParsedView {
  readonly isReachable: boolean;
  readonly namespace?: string;
  readonly usings: ReadonlyArray<string>;
  readonly objects: ReadonlyArray<ParsedObject>;
  readonly diagnostics: ReadonlyArray<ParseDiagnostic>;
}

export interface ParsedObject extends Omit<
  AlObject,
  'inConditionalRegion' | 'routines' | 'source' | 'tableNo' | 'requestPageSource'
> {
  /** Offset of its `{`, shared by alternative headers in `#if` branches. */
  readonly bodyOffset?: number;
  readonly source?: ParsedSource;
  readonly tableNo?: ParsedSource;
  readonly requestPageSource?: ParsedSource;
  readonly routines: ReadonlyArray<ParsedRoutine>;
}

export type ParsedSource = Omit<TableSource, 'inConditionalRegion'>;

/** `bodyOffset` is shared by alternative signatures in `#if` branches. */
export type ParsedRoutine = Routine;

type SourceKey = 'source' | 'tableNo' | 'requestPageSource';

interface ObjectGroup {
  readonly first: ParsedObject;
  readonly parts: { readonly view: ParsedView; readonly object: ParsedObject }[];
}

/** Joins the views of a file into one model. A node that is in several views appears once. */
export function mergeViews(views: ReadonlyArray<ParsedView>): AlFile {
  const namespace = views.find((view) => view.namespace !== undefined)?.namespace;
  const reachable = views.filter(({ isReachable }) => isReachable);
  const reachableCount = reachable.length;
  const seen = new Set<number>();
  return {
    ...(namespace === undefined ? {} : { namespace }),
    usings: [...new Set(views.flatMap(({ usings }) => usings))],
    objects: groupObjects(views).map((group) => mergeObject(group, reachableCount, seen)),
    diagnostics: mergeDiagnostics(reachable),
  };
}

function groupObjects(views: ReadonlyArray<ParsedView>): ReadonlyArray<ObjectGroup> {
  const groups: ObjectGroup[] = [];
  const byKey = new Map<string, ObjectGroup>();
  for (const view of views) {
    for (const object of view.objects) {
      const keys = objectKeys(object);
      const group =
        keys
          .map((key) => byKey.get(key))
          .find((known) => known?.parts.every((part) => part.view !== view)) ??
        addTo(groups, { first: object, parts: [] });
      group.parts.push({ view, object });
      for (const key of keys) {
        byKey.set(key, byKey.get(key) ?? group);
      }
    }
  }
  return groups.sort((left, right) => bySpan(left.first, right.first));
}

/** Same body, or the same object declared again in another branch. */
function objectKeys(object: ParsedObject): ReadonlyArray<string> {
  const { kind, name, bodyOffset } = object;
  const named = `${kind} ${name.toLowerCase()}`;
  return bodyOffset === undefined ? [named] : [`{${String(bodyOffset)}`, named];
}

function mergeObject(group: ObjectGroup, reachableCount: number, seen: Set<number>): AlObject {
  const { kind, id, name, target, span } = group.first;
  const objects = group.parts.map(({ object }) => object);
  const reachableParts = group.parts.filter(({ view }) => view.isReachable);
  const routines = mergeRoutines(
    objects.flatMap((object) => object.routines),
    seen,
  );
  return {
    kind,
    ...(id === undefined ? {} : { id }),
    name,
    ...(target === undefined ? {} : { target }),
    ...mergeSource(group, 'source'),
    ...mergeSource(group, 'tableNo'),
    ...mergeSource(group, 'requestPageSource'),
    dataItems: mergeDataItems(objects.flatMap(({ dataItems }) => dataItems)),
    globals: takeNew(
      objects.flatMap(({ globals }) => globals),
      seen,
    ),
    routines,
    inConditionalRegion: reachableParts.length < reachableCount,
    span,
  };
}

/** Alternatives in branches are one source: the first one, as the object has one record. */
function mergeSource(group: ObjectGroup, key: SourceKey): Partial<Record<SourceKey, TableSource>> {
  const reachable = group.parts.filter(({ view }) => view.isReachable);
  const source = group.parts.find(({ object }) => object[key] !== undefined)?.object[key];
  if (source === undefined) {
    return {};
  }
  const isInEveryView =
    reachable.length > 0 && reachable.every(({ object }) => object[key] !== undefined);
  return { [key]: { ...source, inConditionalRegion: !isInEveryView } };
}

function mergeRoutines(
  routines: ReadonlyArray<ParsedRoutine>,
  seen: Set<number>,
): ReadonlyArray<Routine> {
  const groups: ParsedRoutine[][] = [];
  const byKey = new Map<string, ParsedRoutine[]>();
  for (const routine of routines) {
    const keys = [`s${String(routine.span.start.offset)}`];
    if (routine.bodyOffset !== undefined) {
      keys.push(`b${String(routine.bodyOffset)}`);
    }
    const group = keys.map((key) => byKey.get(key)).find((known) => known !== undefined);
    const target = group ?? addTo(groups, []);
    target.push(routine);
    for (const key of keys) {
      byKey.set(key, target);
    }
  }
  return groups.map((group) => mergeRoutine(group, seen)).sort(bySpan);
}

function mergeRoutine(group: ReadonlyArray<ParsedRoutine>, seen: Set<number>): Routine {
  const [first] = group;
  if (first === undefined) {
    throw new Error('A routine group is never empty');
  }
  const { kind, name, access, returnType, bodyOffset, span } = first;
  const collect = (select: (routine: Routine) => ReadonlyArray<VariableDecl>) =>
    takeNew(group.flatMap(select), seen);
  return {
    kind,
    name,
    access,
    parameters: collect(({ parameters }) => parameters),
    returnValues: collect(({ returnValues }) => returnValues),
    locals: collect(({ locals }) => locals),
    ...(returnType === undefined ? {} : { returnType }),
    ...(bodyOffset === undefined ? {} : { bodyOffset }),
    span,
  };
}

function mergeDataItems(items: ReadonlyArray<DataItem>): ReadonlyArray<DataItem> {
  const merged = new Map<number, DataItem>();
  for (const item of items) {
    const known = merged.get(item.span.start.offset);
    const isTemporary = item.isTemporary || (known?.isTemporary ?? false);
    merged.set(item.span.start.offset, { ...(known ?? item), isTemporary });
  }
  return [...merged.values()].sort(bySpan);
}

function takeNew(
  variables: ReadonlyArray<VariableDecl>,
  seen: Set<number>,
): ReadonlyArray<VariableDecl> {
  const result: VariableDecl[] = [];
  for (const variable of variables) {
    if (!seen.has(variable.span.start.offset)) {
      seen.add(variable.span.start.offset);
      result.push(variable);
    }
  }
  return result.sort(bySpan);
}

function mergeDiagnostics(views: ReadonlyArray<ParsedView>): ReadonlyArray<ParseDiagnostic> {
  const merged = new Map<string, ParseDiagnostic>();
  for (const diagnostic of views.flatMap(({ diagnostics }) => diagnostics)) {
    merged.set(`${String(diagnostic.span.start.offset)} ${diagnostic.message}`, diagnostic);
  }
  return [...merged.values()].sort(bySpan);
}

function bySpan(left: { readonly span: Span }, right: { readonly span: Span }): number {
  return left.span.start.offset - right.span.start.offset;
}

function addTo<T>(list: T[], item: T): T {
  list.push(item);
  return item;
}
