import { equalsIgnoreCase } from '../text/equals-ignore-case';

/**
 * Which `with` quick fixes of AL Language to run, and in which order (ADR 0006). The fixes
 * themselves belong to AL Language; this only decides from the diagnostics.
 */

export type WithKind = 'implicit' | 'explicit';

/** `one`: a single place. `object` exists for the implicit with only. */
export type WithFixScope = 'one' | 'object' | 'project';

export type WithTarget = 'routine' | 'object' | 'project';

export interface WithDiagnostic {
  /** Identifies the document; compared, never read. */
  readonly file: string;
  readonly code: string;
  /** Offset of the start of the diagnostic in its document. */
  readonly start: number;
}

export interface WithFix {
  readonly file: string;
  readonly kind: WithKind;
  readonly scope: WithFixScope;
  readonly start: number;
}

export interface OffsetSpan {
  readonly start: number;
  readonly end: number;
}

const KINDS: ReadonlyArray<readonly [string, WithKind]> = [
  ['AL0604', 'implicit'],
  ['AL0605', 'implicit'],
  ['AL0606', 'explicit'],
  ['AL0607', 'explicit'],
];

export function withKindOf(code: string): WithKind | undefined {
  return KINDS.find(([known]) => equalsIgnoreCase(known, code))?.[1];
}

/**
 * The fixes of one round. Single fixes (`one`) all run, from the end to the start, so the places
 * still to do keep their offsets. A fix of a whole object or project moves every place after it, so
 * only one of them runs: the others are candidates, from the first place on, in case AL Language
 * offers nothing at a place. The diagnostics must be read again before the next round.
 */
export function planWithFixes(
  diagnostics: ReadonlyArray<WithDiagnostic>,
  target: WithTarget,
  span: OffsetSpan | undefined,
): ReadonlyArray<WithFix> {
  const places = withPlaces(diagnostics, target === 'project' ? undefined : span);
  switch (target) {
    case 'routine':
      return span === undefined ? [] : places.map((place) => ({ ...place, scope: 'one' }));
    case 'object':
      return span === undefined ? [] : planObject(places);
    case 'project':
      return planProject(places);
    default: {
      const unknown: never = target;
      throw new Error(`Unknown target: ${String(unknown)}`);
    }
  }
}

interface Place {
  readonly file: string;
  readonly kind: WithKind;
  readonly start: number;
}

/** Places inside `span` (when given), the last one first. */
function withPlaces(
  diagnostics: ReadonlyArray<WithDiagnostic>,
  span: OffsetSpan | undefined,
): ReadonlyArray<Place> {
  const places: Place[] = [];
  for (const { file, code, start } of diagnostics) {
    const kind = withKindOf(code);
    const isInside = span === undefined || (start >= span.start && start <= span.end);
    if (kind !== undefined && isInside) {
      places.push({ file, kind, start });
    }
  }
  return places.sort((a, b) => b.file.localeCompare(a.file) || b.start - a.start);
}

function planObject(places: ReadonlyArray<Place>): ReadonlyArray<WithFix> {
  const statements = places.filter(({ kind }) => kind === 'explicit');
  if (statements.length > 0) {
    return statements.map((place) => ({ ...place, scope: 'one' }));
  }
  return [...places].reverse().map((place) => ({ ...place, scope: 'object' }));
}

/** The implicit with first: its fix may touch code inside `with` statements. */
function planProject(places: ReadonlyArray<Place>): ReadonlyArray<WithFix> {
  const implicit = places.filter(({ kind }) => kind === 'implicit');
  const chosen = implicit.length > 0 ? implicit : places;
  return [...chosen].reverse().map((place) => ({ ...place, scope: 'project' }));
}
