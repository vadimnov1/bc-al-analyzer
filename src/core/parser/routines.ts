import type { Access, RoutineKind, VariableDecl } from '../model/al-file';
import type { Position } from '../model/position';
import { isDeclarationKeyword, parseDeclaration, parseType, parseVarSection } from './declarations';
import type { ParsedRoutine } from './merge-views';
import { startsNumberedObject } from './object-start';
import type { TokenStream } from './token-stream';
import { isNameToken, isPunctuationToken } from './token-stream';

/** Reads a routine from its name on; the caller has consumed `procedure`, `trigger` or `event`. */
export function parseRoutine(
  stream: TokenStream,
  kind: RoutineKind,
  access: Access,
  start: Position,
): ParsedRoutine {
  const name = parseRoutineName(stream);
  const parameters = parseParameters(stream);
  const { returnType, returnValues } = parseReturn(stream);
  stream.takePunctuation(';');
  const locals = stream.takeKeyword('var') ? parseVarSection(stream, 'local', false) : [];
  const bodyOffset = stream.isKeyword('begin') ? stream.current.span.start.offset : undefined;
  if (stream.takeKeyword('begin')) {
    skipBody(stream);
  }
  return {
    kind,
    name,
    access,
    parameters,
    returnValues,
    ...(returnType === undefined ? {} : { returnType }),
    locals,
    span: { start, end: stream.lastEnd },
    ...(bodyOffset === undefined ? {} : { bodyOffset }),
  };
}

/** Skips to the `end` of a consumed `begin`, or to what shows that the body is not closed. */
export function skipBody(stream: TokenStream): void {
  let depth = 1;
  while (depth > 0 && !stream.isAtEnd) {
    if (endsUnclosedBody(stream)) {
      return;
    }
    if (!isMemberName(stream)) {
      if (stream.isKeyword('begin', 'case')) {
        depth += 1;
      } else if (stream.isKeyword('end')) {
        depth -= 1;
      }
    }
    stream.advance();
  }
  stream.takePunctuation(';');
}

function endsUnclosedBody(stream: TokenStream): boolean {
  return (
    stream.isPunctuation('{', '}') ||
    (startsDeclaration(stream) && !isMemberName(stream)) ||
    startsNumberedObject(stream)
  );
}

/** `var`, `procedure`, `trigger`, or an access modifier in front of them. */
function startsDeclaration(stream: TokenStream): boolean {
  return isDeclarationKeyword(stream) && !stream.isKeyword('begin', 'end');
}

function isMemberName(stream: TokenStream): boolean {
  return isPunctuationToken(stream.peek(-1), '.', '::');
}

/** Reads `Post`, `"My Trigger"` or `Addin::OnReady`. */
function parseRoutineName(stream: TokenStream): string {
  let name = '';
  while (isNameToken(stream.current) && !isDeclarationKeyword(stream)) {
    name += stream.advance().text;
    if (!stream.isPunctuation('.', '::')) {
      break;
    }
    name += stream.advance().text;
  }
  return name;
}

function parseParameters(stream: TokenStream): ReadonlyArray<VariableDecl> {
  const parameters: VariableDecl[] = [];
  if (!stream.takePunctuation('(')) {
    return parameters;
  }
  while (!stream.isPunctuation(')', '{', '}') && !startsNumberedObject(stream) && !stream.isAtEnd) {
    const start = stream.position;
    const byRef = stream.takeKeyword('var');
    if (isDeclarationKeyword(stream)) {
      return parameters;
    }
    const declared = parseDeclaration(stream, 'parameter', false, byRef);
    parameters.push(...declared);
    const isSeparated = stream.takePunctuation(';');
    if (isDeclarationKeyword(stream) && !(isSeparated && stream.isKeyword('var'))) {
      // The parameter list is not closed; a local `var` section or the body follows.
      return parameters;
    }
    if (stream.position === start) {
      stream.advance();
    }
  }
  stream.takePunctuation(')');
  return parameters;
}

function parseReturn(stream: TokenStream): Pick<ParsedRoutine, 'returnType' | 'returnValues'> {
  if (stream.takePunctuation(':')) {
    return { returnType: parseType(stream), returnValues: [] };
  }
  if (!isNameToken(stream.current) || !isPunctuationToken(stream.peek(1), ':')) {
    return { returnValues: [] };
  }
  const returnValues = parseDeclaration(stream, 'return');
  const returnType = returnValues[0]?.type;
  return returnType === undefined ? { returnValues } : { returnType, returnValues };
}
