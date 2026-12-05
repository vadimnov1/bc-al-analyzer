import type { RoutineBody } from '../statements/routine-body';

/** Words that the rules add and remove. */
const STRUCTURE = new Set([
  ...['begin', 'end', 'if', 'then', 'else', 'not', 'exit', 'continue', 'case', 'of'],
  ...['true', 'false'],
]);

/**
 * Safety net behind the rules: names, texts and comments must all survive in the same order.
 * A call that ends up behind `//` would otherwise disappear without a compiler error.
 */
export function hasSameContent(before: RoutineBody, after: RoutineBody): boolean {
  return contentOf(before) === contentOf(after) && commentsOf(before) === commentsOf(after);
}

/** The same without the order and number of names, for a rule that merges repeated names. */
export function hasSameComments(before: RoutineBody, after: RoutineBody): boolean {
  return commentsOf(before) === commentsOf(after);
}

function contentOf(body: RoutineBody): string {
  const content = body.tokens.filter(
    ({ kind, text }) =>
      kind === 'quotedIdentifier' ||
      kind === 'string' ||
      (kind === 'identifier' && !STRUCTURE.has(text.toLowerCase())),
  );
  return JSON.stringify(content.map(({ kind, text }) => [kind, text]));
}

function commentsOf(body: RoutineBody): string {
  return JSON.stringify(body.comments.map(({ text }) => text.trimEnd()));
}
