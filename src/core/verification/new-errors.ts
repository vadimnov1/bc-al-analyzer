export interface CompilerError {
  readonly file: string;
  readonly code: string;
  readonly message: string;
  /** Zero-based; not part of the identity, because edits move errors. */
  readonly line: number;
}

/** Errors in `after` that were not in `before`. Two equal errors are told apart by their number. */
export function findNewErrors(
  before: ReadonlyArray<CompilerError>,
  after: ReadonlyArray<CompilerError>,
): ReadonlyArray<CompilerError> {
  const known = new Map<string, number>();
  for (const error of before) {
    known.set(keyOf(error), (known.get(keyOf(error)) ?? 0) + 1);
  }
  return after.filter((error) => {
    const left = known.get(keyOf(error)) ?? 0;
    known.set(keyOf(error), left - 1);
    return left <= 0;
  });
}

function keyOf({ file, code, message }: CompilerError): string {
  return JSON.stringify([file, code, message]);
}
