import type { Token } from '../lexer/token';
import type { AlObjectKind } from '../model/al-file';
import { AL_OBJECT_KINDS } from '../model/al-file';
import type { TokenStream } from './token-stream';
import { isKeywordToken, isNameToken, isPunctuationToken } from './token-stream';

const KINDS: ReadonlyMap<string, AlObjectKind> = new Map(
  AL_OBJECT_KINDS.map((kind) => [kind, kind]),
);

export function toObjectKind(token: Token): AlObjectKind | undefined {
  return token.kind === 'identifier' ? KINDS.get(token.text.toLowerCase()) : undefined;
}

/**
 * `<kind> <id> <name> {` (or `extends` and the like): unambiguous enough to be a new object even
 * where the previous one is not closed.
 */
export function startsNumberedObject(stream: TokenStream): boolean {
  if (stream.peek(1).kind !== 'number' || !isNameToken(stream.peek(2))) {
    return false;
  }
  const afterName = stream.peek(3);
  return (
    toObjectKind(stream.current) !== undefined &&
    (isPunctuationToken(afterName, '{') ||
      isKeywordToken(afterName, 'extends', 'implements', 'customizes'))
  );
}
