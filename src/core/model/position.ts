/** Zero-based line and character (UTF-16 code units, as in VS Code) plus the absolute offset. */
export interface Position {
  readonly line: number;
  readonly character: number;
  readonly offset: number;
}

export interface Span {
  readonly start: Position;
  readonly end: Position;
}
