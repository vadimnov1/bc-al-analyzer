import type { AlObjectKind, DataItem, VariableDecl } from '../model/al-file';
import type { Position } from '../model/position';
import type { ParsedObject, ParsedRoutine, ParsedSource } from './merge-views';

export interface ObjectHeader {
  readonly kind: AlObjectKind;
  readonly id?: number;
  readonly name: string;
  readonly target?: string;
  readonly start: Position;
}

export interface SourceBuilder {
  table?: string;
  isTemporary: boolean;
}

export interface DataItemBuilder extends DataItem {
  isTemporary: boolean;
}

/** Mutable while parsing; `build` returns the immutable result. */
export class ObjectBuilder {
  readonly source: SourceBuilder = { isTemporary: false };
  readonly tableNo: SourceBuilder = { isTemporary: false };
  readonly requestPage: SourceBuilder = { isTemporary: false };
  readonly dataItems: DataItemBuilder[] = [];
  readonly globals: VariableDecl[] = [];
  readonly routines: ParsedRoutine[] = [];
  bodyOffset: number | undefined;
  end: Position;

  constructor(readonly header: ObjectHeader) {
    this.end = header.start;
  }

  build(): ParsedObject {
    const { start, ...header } = this.header;
    const source = toSource(this.source);
    const tableNo = toSource(this.tableNo);
    const requestPageSource = toSource(this.requestPage);
    return {
      ...header,
      ...(this.bodyOffset === undefined ? {} : { bodyOffset: this.bodyOffset }),
      ...(source === undefined ? {} : { source }),
      ...(tableNo === undefined ? {} : { tableNo }),
      ...(requestPageSource === undefined ? {} : { requestPageSource }),
      dataItems: this.dataItems,
      globals: this.globals,
      routines: this.routines,
      span: { start, end: this.end },
    };
  }
}

function toSource({ table, isTemporary }: SourceBuilder): ParsedSource | undefined {
  return table === undefined ? undefined : { table, isTemporary };
}
