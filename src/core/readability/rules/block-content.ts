import type { RoutineBody } from '../../statements/routine-body';
import type { BlockStatement } from '../../statements/statement';

export interface BlockContent {
  readonly text: string;
  /** Where the replaced text ends: after the `;` of the block when the content has its own. */
  readonly end: number;
}

/** The statements and comments of a block, to be put in place of the block and at `indent`. */
export function blockContent(
  body: RoutineBody,
  block: BlockStatement,
  semicolon: number | undefined,
  indent: string,
): BlockContent | undefined {
  const [first] = block.statements;
  const last = block.statements.at(-1);
  // What follows on the line would end up behind the last comment of the block.
  if (first === undefined || last === undefined || !body.endsLine(semicolon ?? block.last)) {
    return undefined;
  }
  const blockEnd = body.endOf(block.last);
  const innerStart = body.endOf(block.first);
  const inner = body.text.slice(innerStart, body.startOf(block.last));
  const start = innerStart + (inner.length - inner.trimStart().length);
  const end = innerStart + inner.trimEnd().length;
  const text = body.reindent(start, end, body.indentAt(body.startOf(first.first)), indent);
  if (last.semicolon === undefined) {
    // The `;` of the block has to follow the last statement directly.
    const hasComment = body.hasComment(body.endOf(last.last), blockEnd);
    return hasComment ? undefined : { text, end: blockEnd };
  }
  if (semicolon === undefined) {
    return { text, end: blockEnd };
  }
  const semicolonEnd = body.endOf(semicolon);
  return body.hasComment(blockEnd, semicolonEnd) ? undefined : { text, end: semicolonEnd };
}
