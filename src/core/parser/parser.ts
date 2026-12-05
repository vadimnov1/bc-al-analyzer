import { tokenize } from '../lexer/lexer';
import type { Token } from '../lexer/token';
import type { Access, AlFile, AlObjectKind, ParseDiagnostic, RoutineKind } from '../model/al-file';
import type { Position } from '../model/position';
import type { View } from './conditional-views';
import { buildViews } from './conditional-views';
import {
  isDeclarationKeyword,
  parseTableName,
  parseVarSection,
  skipAttribute,
} from './declarations';
import type { ParsedView } from './merge-views';
import { mergeViews } from './merge-views';
import type { DataItemBuilder, SourceBuilder } from './object-builder';
import { ObjectBuilder } from './object-builder';
import { startsNumberedObject, toObjectKind } from './object-start';
import { parseRoutine, skipBody } from './routines';
import { isKeywordToken, isNameToken, isPunctuationToken, TokenStream } from './token-stream';

/** One open `{`. */
type Block =
  | { readonly kind: 'object' | 'requestPage' | 'other' }
  | { readonly kind: 'dataItem'; readonly dataItem: DataItemBuilder };

const OTHER_BLOCK: Block = { kind: 'other' };

/**
 * Parses AL source. Never throws; broken code gives a partial result plus diagnostics.
 * Every branch of `#if` is included.
 */
export function parseAl(source: string): AlFile {
  const tokens = tokenize(source);
  const file = mergeViews(buildViews(tokens).map((view) => new Parser(view).parse()));
  const unterminated = tokens
    .filter(({ isTerminated }) => !isTerminated)
    .map(({ kind, span }) => ({ message: `Unterminated ${kind}`, span }));
  return { ...file, diagnostics: [...unterminated, ...file.diagnostics] };
}

class Parser {
  private readonly stream: TokenStream;
  private readonly diagnostics: ParseDiagnostic[] = [];
  private readonly objects: ObjectBuilder[] = [];
  private readonly usings: string[] = [];
  private namespace: string | undefined;
  /** Start of the attributes in front of the next routine. */
  private attributesStart: Position | undefined;
  private blocks: Block[] = [];
  /** What the next `{` opens. */
  private pendingBlock: Block = OTHER_BLOCK;

  constructor(private readonly view: View) {
    this.stream = new TokenStream(view.tokens);
  }

  parse(): ParsedView {
    while (!this.stream.isAtEnd) {
      const start = this.stream.position;
      const isAttribute = this.stream.isPunctuation('[');
      this.parseNext();
      this.attributesStart = isAttribute ? this.attributesStart : undefined;
      if (this.stream.position === start) {
        this.stream.advance();
      }
    }
    if (this.blocks.length > 0) {
      this.diagnostics.push({ message: 'Missing }', span: this.stream.current.span });
      this.closeObject();
    }
    return {
      isReachable: this.view.isReachable,
      ...(this.namespace === undefined ? {} : { namespace: this.namespace }),
      usings: this.usings,
      objects: this.objects.map((object) => object.build()),
      diagnostics: this.diagnostics,
    };
  }

  private parseNext(): void {
    if (this.parseBrace() || this.parseObjectHeader()) {
      return;
    }
    if (this.blocks.length === 0 && !this.continuesObject()) {
      this.parseFileLevel();
    } else if (!this.parseVariables() && !this.parseRoutine()) {
      this.parseMember();
    }
  }

  private parseBrace(): boolean {
    const { offset } = this.stream.current.span.start;
    if (this.stream.takePunctuation('{')) {
      if (this.pendingBlock.kind === 'object' && this.object !== undefined) {
        this.object.bodyOffset = offset;
      }
      this.blocks.push(this.pendingBlock);
      this.pendingBlock = OTHER_BLOCK;
      return true;
    }
    if (this.stream.takePunctuation('}')) {
      const closed = this.blocks.pop();
      this.pendingBlock = OTHER_BLOCK;
      if (closed?.kind === 'object') {
        this.closeObject();
      }
      return true;
    }
    return false;
  }

  /** A stray `}` closed the object too early. */
  private continuesObject(): boolean {
    const { stream } = this;
    const isMember =
      this.object !== undefined &&
      isDeclarationKeyword(stream) &&
      !stream.isKeyword('begin', 'end');
    if (isMember) {
      this.diagnostics.push({ message: 'Unexpected } before this', span: stream.current.span });
    }
    return isMember;
  }

  private closeObject(): void {
    const object = this.objects.at(-1);
    if (object !== undefined) {
      object.end = this.stream.lastEnd;
    }
  }

  private parseFileLevel(): void {
    if (this.stream.takeKeyword('namespace')) {
      this.namespace = parseTableName(this.stream) ?? this.namespace;
    } else if (this.stream.takeKeyword('using')) {
      const name = parseTableName(this.stream);
      if (name !== undefined) {
        this.usings.push(name);
      }
    } else if (this.stream.takeKeyword('begin')) {
      skipBody(this.stream);
    }
  }

  private parseObjectHeader(): boolean {
    const kind = toObjectKind(this.stream.current);
    if (kind === undefined || !this.isObjectStart(kind)) {
      return false;
    }
    if (this.blocks.length > 0) {
      const { span } = this.stream.current;
      this.diagnostics.push({ message: 'Missing } before the next object', span });
      this.closeObject();
      this.blocks = [];
    }
    const start = this.stream.advance().span.start;
    const id =
      this.stream.current.kind === 'number' ? Number(this.stream.advance().text) : undefined;
    const name = isNameToken(this.stream.current) ? this.stream.advance().text : '';
    const target = this.parseTarget();
    this.skipToBrace();
    this.objects.push(
      new ObjectBuilder({
        kind,
        ...(id === undefined ? {} : { id }),
        name,
        ...(target === undefined ? {} : { target }),
        start,
      }),
    );
    this.pendingBlock = { kind: 'object' };
    return true;
  }

  private isObjectStart(kind: AlObjectKind): boolean {
    if (this.blocks.length > 0) {
      return startsNumberedObject(this.stream);
    }
    const next = this.stream.peek(1);
    const isDotNet = kind === 'dotnet' && isPunctuationToken(next, '{');
    return isDotNet || next.kind === 'number' || isNameToken(next);
  }

  private parseTarget(): string | undefined {
    const hasTarget = this.stream.takeKeyword('extends') || this.stream.takeKeyword('customizes');
    return hasTarget ? parseTableName(this.stream) : undefined;
  }

  /** Skips `implements A, B` and junk, but not into code that follows a half-typed header. */
  private skipToBrace(): void {
    while (
      !this.stream.isAtEnd &&
      !this.stream.isPunctuation('{', '}') &&
      !this.stream.isKeyword('var', 'procedure', 'trigger')
    ) {
      if (
        toObjectKind(this.stream.current) !== undefined &&
        this.stream.peek(1).kind === 'number'
      ) {
        return;
      }
      this.stream.advance();
    }
  }

  private parseVariables(): boolean {
    const isProtected =
      this.stream.isKeyword('protected') && isKeywordToken(this.stream.peek(1), 'var');
    if (isProtected) {
      this.stream.advance();
    }
    if (!this.stream.takeKeyword('var')) {
      return false;
    }
    for (const variable of parseVarSection(this.stream, 'global', isProtected)) {
      this.object?.globals.push(variable);
    }
    return true;
  }

  private parseRoutine(): boolean {
    if (this.stream.isPunctuation('[')) {
      this.attributesStart ??= this.stream.current.span.start;
      skipAttribute(this.stream);
      return true;
    }
    if (this.stream.takeKeyword('begin')) {
      skipBody(this.stream);
      return true;
    }
    const start = this.attributesStart ?? this.stream.current.span.start;
    const access = toAccess(this.stream.current);
    const kindToken = access === undefined ? this.stream.current : this.stream.peek(1);
    const kind = this.toRoutineKind(kindToken);
    if (kind === undefined) {
      return false;
    }
    this.stream.advance();
    if (access !== undefined) {
      this.stream.advance();
    }
    this.addRoutine(kind, access ?? 'public', start);
    return true;
  }

  private addRoutine(kind: RoutineKind, access: Access, start: Position): void {
    const routine = parseRoutine(this.stream, kind, access, start);
    this.object?.routines.push(routine);
  }

  private toRoutineKind(token: Token): RoutineKind | undefined {
    if (isKeywordToken(token, 'procedure')) {
      return 'procedure';
    }
    if (isKeywordToken(token, 'trigger')) {
      return 'trigger';
    }
    const isEvent = this.object?.header.kind === 'controladdin' && isKeywordToken(token, 'event');
    return isEvent ? 'event' : undefined;
  }

  /** Properties and sections that name a table. Only at the start of a member. */
  private parseMember(): void {
    const { object } = this;
    if (object === undefined || !isPunctuationToken(this.stream.peek(-1), '{', '}', ';')) {
      return;
    }
    const next = this.stream.peek(1);
    if (this.stream.isKeyword('requestpage') && isPunctuationToken(next, '{')) {
      this.pendingBlock = { kind: 'requestPage' };
    } else if (this.stream.isKeyword('dataitem', 'tableelement') && isPunctuationToken(next, '(')) {
      this.parseDataItem(object);
    } else if (isPunctuationToken(next, '=')) {
      this.parseProperty(object);
    }
  }

  private parseDataItem(object: ObjectBuilder): void {
    const inConditionalRegion = this.stream.isConditional;
    const kind = this.stream.isKeyword('dataitem') ? 'dataitem' : 'tableelement';
    this.stream.advance();
    this.stream.advance();
    if (!isNameToken(this.stream.current)) {
      return;
    }
    const { text: name, span } = this.stream.advance();
    const table = this.stream.takePunctuation(';') ? parseTableName(this.stream) : undefined;
    this.stream.takePunctuation(')');
    const dataItem: DataItemBuilder = {
      kind,
      name,
      ...(table === undefined ? {} : { table }),
      isTemporary: false,
      inConditionalRegion,
      span,
    };
    object.dataItems.push(dataItem);
    this.pendingBlock = { kind: 'dataItem', dataItem };
  }

  private parseProperty(object: ObjectBuilder): void {
    const block = this.blocks.at(-1);
    if (block?.kind === 'dataItem') {
      if (this.takeProperty('UseTemporary')) {
        block.dataItem.isTemporary = this.stream.isKeyword('true');
      }
    } else if (block?.kind === 'requestPage') {
      this.parseSourceProperty(object.requestPage);
    } else if (block?.kind === 'object' && object.header.kind === 'page') {
      this.parseSourceProperty(object.source);
    } else if (block?.kind === 'object' && object.header.kind === 'codeunit') {
      if (this.takeProperty('TableNo')) {
        object.tableNo.table = parseTableName(this.stream) ?? object.tableNo.table;
      }
    }
  }

  private parseSourceProperty(source: SourceBuilder): void {
    if (this.takeProperty('SourceTable')) {
      source.table = parseTableName(this.stream) ?? source.table;
    } else if (this.takeProperty('SourceTableTemporary')) {
      source.isTemporary = this.stream.isKeyword('true');
    }
  }

  /** Consumes `<name> =`. */
  private takeProperty(name: string): boolean {
    if (!this.stream.takeKeyword(name)) {
      return false;
    }
    this.stream.advance();
    return true;
  }

  private get object(): ObjectBuilder | undefined {
    return this.objects.at(-1);
  }
}

function toAccess(token: Token): Access | undefined {
  const modifiers = ['local', 'internal', 'protected'] as const;
  return modifiers.find((modifier) => isKeywordToken(token, modifier));
}
