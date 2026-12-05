import type { AlFile, AlObject, AlObjectKind, VariableDecl } from '../model/al-file';
import type { Span } from '../model/position';
import type { Analyzer } from './analyzer';

export const RECORD_CATEGORIES = [
  'global',
  'local',
  'parameter',
  'return',
  'implicit',
  'dataitem',
  'tableelement',
] as const;

export type RecordCategory = (typeof RECORD_CATEGORIES)[number];

export interface RecordVariable {
  readonly name: string;
  readonly category: RecordCategory;
  /** Absent when the file does not name it, as in a page extension. */
  readonly table?: string;
  readonly isTemporary: boolean;
  readonly isConditional: boolean;
  readonly arrayDims?: ReadonlyArray<number>;
  readonly routine?: string;
  /** For implicit variables the span of the object. */
  readonly span: Span;
}

export interface TableCount {
  readonly table?: string;
  readonly count: number;
}

export interface RoutineCount {
  readonly name: string;
  readonly count: number;
  readonly span: Span;
}

export interface ObjectRecords {
  readonly kind: AlObjectKind;
  readonly name: string;
  readonly count: number;
  readonly routines: ReadonlyArray<RoutineCount>;
}

export interface RecordVariablesResult {
  readonly total: number;
  readonly byCategory: Readonly<Record<RecordCategory, number>>;
  /** Highest count first. Table names are merged ignoring case. */
  readonly byTable: ReadonlyArray<TableCount>;
  readonly objects: ReadonlyArray<ObjectRecords>;
  readonly variables: ReadonlyArray<RecordVariable>;
}

/** Counting rules: docs/features/record-variables.md */
export const recordVariablesAnalyzer: Analyzer<RecordVariablesResult> = {
  id: 'record-variables',
  title: 'Record variables',
  analyze: analyzeRecordVariables,
};

function analyzeRecordVariables(file: AlFile): RecordVariablesResult {
  const variables: RecordVariable[] = [];
  const objects = file.objects.map((object) => {
    const objectVariables = [
      ...implicitRecords(object),
      ...dataItemRecords(object),
      ...object.globals.flatMap((variable) => toRecord(variable)),
    ];
    const routines = object.routines.map((routine) => {
      const { parameters, returnValues, locals } = routine;
      const declared = [...parameters, ...returnValues, ...locals];
      const records = declared.flatMap((variable) => toRecord(variable, routine.name));
      for (const record of records) {
        objectVariables.push(record);
      }
      return { name: routine.name, count: records.length, span: routine.span };
    });
    for (const variable of objectVariables) {
      variables.push(variable);
    }
    return { kind: object.kind, name: object.name, count: objectVariables.length, routines };
  });
  return {
    total: variables.length,
    byCategory: countByCategory(variables),
    byTable: countByTable(variables),
    objects,
    variables,
  };
}

function toRecord(variable: VariableDecl, routine?: string): ReadonlyArray<RecordVariable> {
  const { name, scope, type, inConditionalRegion, span } = variable;
  if (type.name !== 'Record') {
    return [];
  }
  return [
    {
      name,
      category: scope,
      ...(type.target === undefined ? {} : { table: type.target }),
      isTemporary: type.isTemporary,
      isConditional: inConditionalRegion,
      ...(type.arrayDims === undefined ? {} : { arrayDims: type.arrayDims }),
      ...(routine === undefined ? {} : { routine }),
      span,
    },
  ];
}

function dataItemRecords(object: AlObject): ReadonlyArray<RecordVariable> {
  return object.dataItems.map(({ kind, name, table, isTemporary, inConditionalRegion, span }) => ({
    name,
    category: kind,
    ...(table === undefined ? {} : { table }),
    isTemporary,
    isConditional: inConditionalRegion,
    span,
  }));
}

function implicitRecords(object: AlObject): ReadonlyArray<RecordVariable> {
  const records: RecordVariable[] = [];
  const add = (names: ReadonlyArray<string>, table?: string, flags?: ImplicitFlags): void => {
    for (const name of names) {
      records.push({
        name,
        category: 'implicit',
        ...(table === undefined ? {} : { table }),
        isTemporary: flags?.isTemporary ?? false,
        isConditional: object.inConditionalRegion || (flags?.inConditionalRegion ?? false),
        span: object.span,
      });
    }
  };
  if (object.kind === 'table') {
    add(['Rec', 'xRec'], object.name);
  } else if (object.kind === 'tableextension') {
    add(['Rec', 'xRec'], object.target);
  } else if (object.kind === 'pageextension') {
    // The base page decides on the table, and it is in another file.
    add(['Rec', 'xRec']);
  } else if (object.source !== undefined) {
    add(['Rec', 'xRec'], object.source.table, object.source);
  } else if (object.tableNo !== undefined) {
    // TableNo adds only a `Rec` parameter to OnRun.
    add(['Rec'], object.tableNo.table, object.tableNo);
  }
  if (object.requestPageSource !== undefined) {
    add(['Rec', 'xRec'], object.requestPageSource.table, object.requestPageSource);
  }
  return records;
}

interface ImplicitFlags {
  readonly isTemporary: boolean;
  readonly inConditionalRegion: boolean;
}

function countByCategory(
  variables: ReadonlyArray<RecordVariable>,
): Readonly<Record<RecordCategory, number>> {
  const counts = {
    global: 0,
    local: 0,
    parameter: 0,
    return: 0,
    implicit: 0,
    dataitem: 0,
    tableelement: 0,
  };
  for (const { category } of variables) {
    counts[category] += 1;
  }
  return counts;
}

function countByTable(variables: ReadonlyArray<RecordVariable>): ReadonlyArray<TableCount> {
  const counts = new Map<string | undefined, { table?: string; count: number }>();
  for (const { table } of variables) {
    const key = table?.toLowerCase();
    const entry = counts.get(key) ?? { ...(table === undefined ? {} : { table }), count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((left, right) => right.count - left.count);
}
