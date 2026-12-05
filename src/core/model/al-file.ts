import type { Span } from './position';

export interface ParseDiagnostic {
  readonly message: string;
  readonly span: Span;
}

export interface AlFile {
  readonly namespace?: string;
  readonly usings: ReadonlyArray<string>;
  readonly objects: ReadonlyArray<AlObject>;
  readonly diagnostics: ReadonlyArray<ParseDiagnostic>;
}

export const AL_OBJECT_KINDS = [
  'codeunit',
  'controladdin',
  'dotnet',
  'entitlement',
  'enum',
  'enumextension',
  'interface',
  'page',
  'pagecustomization',
  'pageextension',
  'permissionset',
  'permissionsetextension',
  'profile',
  'profileextension',
  'query',
  'report',
  'reportextension',
  'table',
  'tableextension',
  'xmlport',
] as const;

export type AlObjectKind = (typeof AL_OBJECT_KINDS)[number];

export interface AlObject {
  readonly kind: AlObjectKind;
  readonly id?: number;
  readonly name: string;
  /** Target of `extends` or `customizes`. */
  readonly target?: string;
  /** `SourceTable` of a page. */
  readonly source?: TableSource;
  /** `TableNo` of a codeunit. */
  readonly tableNo?: TableSource;
  /** `SourceTable` of a request page. */
  readonly requestPageSource?: TableSource;
  readonly dataItems: ReadonlyArray<DataItem>;
  readonly globals: ReadonlyArray<VariableDecl>;
  readonly routines: ReadonlyArray<Routine>;
  /** Some combinations of preprocessor symbols remove the object. */
  readonly inConditionalRegion: boolean;
  readonly span: Span;
}

export interface TableSource {
  readonly table: string;
  readonly isTemporary: boolean;
  readonly inConditionalRegion: boolean;
}

/** `dataitem` of a report or query, or `tableelement` of an XMLport. */
export interface DataItem {
  readonly kind: 'dataitem' | 'tableelement';
  readonly name: string;
  readonly table?: string;
  readonly isTemporary: boolean;
  readonly inConditionalRegion: boolean;
  readonly span: Span;
}

export type RoutineKind = 'procedure' | 'trigger' | 'event';
export type Access = 'public' | 'local' | 'internal' | 'protected';

export interface Routine {
  readonly kind: RoutineKind;
  readonly name: string;
  readonly access: Access;
  readonly parameters: ReadonlyArray<VariableDecl>;
  /** Named return values; more than one only as alternatives in `#if` branches. */
  readonly returnValues: ReadonlyArray<VariableDecl>;
  readonly locals: ReadonlyArray<VariableDecl>;
  /** Also for a named return value. */
  readonly returnType?: TypeRef;
  /** Offset of `begin`. Absent without a body. */
  readonly bodyOffset?: number;
  readonly span: Span;
}

export type VariableScope = 'global' | 'local' | 'parameter' | 'return';

export interface VariableDecl {
  readonly name: string;
  readonly scope: VariableScope;
  readonly type: TypeRef;
  /** `var` parameter. */
  readonly byRef: boolean;
  /** Declared in `protected var`. */
  readonly isProtected: boolean;
  readonly inConditionalRegion: boolean;
  readonly span: Span;
}

export interface TypeRef {
  /** Type keyword. `Record` is normalized, other types keep the source spelling. */
  readonly name: string;
  /** Table of a `Record`, unquoted. Absent while the declaration is half-typed. */
  readonly target?: string;
  readonly isTemporary: boolean;
  readonly arrayDims?: ReadonlyArray<number>;
}
