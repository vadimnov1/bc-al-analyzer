import type { TypeRef, VariableDecl, VariableScope } from '../model/al-file';
import { startsNumberedObject } from './object-start';
import type { TokenStream } from './token-stream';
import { isKeywordToken, isNameToken, isPunctuationToken } from './token-stream';

/** Reads `[attributes] a, b: Type;` declarations until something else starts. */
export function parseVarSection(
  stream: TokenStream,
  scope: VariableScope,
  isProtected: boolean,
): ReadonlyArray<VariableDecl> {
  const variables: VariableDecl[] = [];
  while (!isHardStop(stream)) {
    const start = stream.position;
    if (stream.isPunctuation('[')) {
      skipAttribute(stream);
    } else {
      for (const variable of parseDeclaration(stream, scope, isProtected)) {
        variables.push(variable);
      }
      stream.takePunctuation(';');
    }
    if (stream.position === start) {
      stream.advance();
    }
  }
  return variables;
}

/** Reads one `a, b: Type`. Returns nothing when there is no `:` after the names. */
export function parseDeclaration(
  stream: TokenStream,
  scope: VariableScope,
  isProtected = false,
  byRef = false,
): ReadonlyArray<VariableDecl> {
  const names: Pick<VariableDecl, 'name' | 'span' | 'inConditionalRegion'>[] = [];
  do {
    if (!isNameToken(stream.current)) {
      break;
    }
    const inConditionalRegion = stream.isConditional;
    const token = stream.advance();
    names.push({ name: token.text, span: token.span, inConditionalRegion });
  } while (stream.takePunctuation(','));

  if (!stream.takePunctuation(':')) {
    return [];
  }
  const type = parseType(stream);
  return names.map((name) => ({ ...name, scope, type, byRef, isProtected }));
}

export function parseType(stream: TokenStream): TypeRef {
  const arrayDims = parseArrayPrefix(stream);
  const array = arrayDims === undefined ? {} : { arrayDims };
  if (!stream.isKeyword('record')) {
    const name = isTypeEnd(stream) ? '' : stream.current.text;
    skipType(stream);
    return { name, isTemporary: false, ...array };
  }
  stream.advance();
  const target = parseTableName(stream);
  const isTemporary = stream.takeKeyword('temporary');
  return {
    name: 'Record',
    ...(target === undefined ? {} : { target }),
    isTemporary,
    ...array,
  };
}

/** Reads `Customer`, `"Sales Line"`, `18` or `Microsoft.Sales.Customer.Customer`. */
export function parseTableName(stream: TokenStream): string | undefined {
  if (stream.current.kind === 'number') {
    return stream.advance().text;
  }
  // `Cust: Record` without a table yet: the next name already belongs to the next declaration.
  const startsNextDeclaration = isPunctuationToken(stream.peek(1), ':', ',');
  if (!isNameToken(stream.current) || isDeclarationKeyword(stream) || startsNextDeclaration) {
    return undefined;
  }
  if (stream.isKeyword('temporary')) {
    return undefined;
  }
  const parts = [stream.advance().text];
  while (
    stream.isPunctuation('.') &&
    isNameToken(stream.peek(1)) &&
    !isPunctuationToken(stream.peek(2), ':', ',')
  ) {
    stream.advance();
    parts.push(stream.advance().text);
  }
  return parts.join('.');
}

/** Words that can only start something other than a variable name. */
export function isDeclarationKeyword(stream: TokenStream): boolean {
  if (stream.isKeyword('local', 'internal', 'protected')) {
    return isKeywordToken(stream.peek(1), 'procedure', 'var', 'trigger');
  }
  return stream.isKeyword('procedure', 'trigger', 'var', 'begin', 'end');
}

/** Skips `[...]` including nested brackets. Stops early when a declaration starts. */
export function skipAttribute(stream: TokenStream): void {
  let depth = 0;
  do {
    if (stream.isPunctuation('[')) {
      depth += 1;
    } else if (stream.isPunctuation(']')) {
      depth -= 1;
    } else if (stream.isPunctuation('{', '}') || isDeclarationKeyword(stream)) {
      return;
    }
    stream.advance();
  } while (depth > 0 && !stream.isAtEnd);
}

function parseArrayPrefix(stream: TokenStream): ReadonlyArray<number> | undefined {
  if (!stream.isKeyword('array') || !isPunctuationToken(stream.peek(1), '[')) {
    return undefined;
  }
  stream.advance();
  stream.advance();
  const dims: number[] = [];
  while (stream.current.kind === 'number' || stream.isPunctuation(',')) {
    const token = stream.advance();
    if (token.kind === 'number') {
      dims.push(Number(token.text));
    }
  }
  stream.takePunctuation(']');
  stream.takeKeyword('of');
  return dims;
}

function skipType(stream: TokenStream): void {
  const start = stream.position;
  const canContainCommas = stream.isKeyword('option', 'label', 'textconst');
  while (!isTypeEnd(stream)) {
    if (stream.isPunctuation(':') && stream.position > start) {
      // Missing semicolon: the names before this colon belong to the next declaration.
      rewindToNames(stream, start, canContainCommas);
      return;
    }
    stream.advance();
  }
}

/** From the `:` back to the first of the names `a, b` before it. */
function rewindToNames(stream: TokenStream, typeStart: number, onlyOne: boolean): void {
  let names = 1;
  while (
    !onlyOne &&
    stream.position - names - 2 > typeStart &&
    isPunctuationToken(stream.peek(-names - 1), ',') &&
    isNameToken(stream.peek(-names - 2))
  ) {
    names += 2;
  }
  stream.rewindTo(stream.position - names);
}

function isTypeEnd(stream: TokenStream): boolean {
  return stream.isPunctuation(';', ')') || isHardStop(stream);
}

function isHardStop(stream: TokenStream): boolean {
  return (
    stream.isAtEnd ||
    stream.isPunctuation('{', '}') ||
    isDeclarationKeyword(stream) ||
    startsNumberedObject(stream)
  );
}
