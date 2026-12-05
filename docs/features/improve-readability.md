# Feature: improve-readability (M3)

- **Status:** rules approved by the product owner on 2026-11-29, implemented. Project command and
  `with` (M4) decided on 2026-12-05.

## Purpose

Make a procedure, trigger or object easier to read: less nesting, no redundant code. The behaviour
must stay the same, and the project must still build.

## Commands

- `BC AL Analyzer: Improve Readability of Procedure`: the routine at the cursor.
- `BC AL Analyzer: Improve Readability of Object`: every routine of the object at the cursor.
- `BC AL Analyzer: Improve Readability of Project`: every routine of every `.al` file of the AL project
  of the active file (the folder of the nearest `app.json`, without nested projects).

All three are in the command palette and in the context menu of AL files. First the quick fixes of
AL Language qualify `with` ([qualify-with](qualify-with.md)), then the rules below run. Changed
routines and objects are formatted with the AL formatter. In the editor, our own change is one undo
step; each quick fix of AL Language is one more. Then `BuildVerifier` builds the project (ADR 0004)
and offers Undo when it no longer builds; that Undo takes back everything, in every file.

Nothing is built when there is nothing to improve. The project command cannot know that while
`qualifyWith` is on, because diagnostics of files that are not open appear only after a build, so it
always builds. Nothing is changed when the first build is cancelled or does not finish.

## Rules

| No. | Rule id                             | From → to                                                      | Only when                                                             |
| --- | ----------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | `earlyExitLoop`                     | `if A then repeat …` → `if not A then exit; repeat …`          | last in the routine, no `else`                                        |
| 2   | `earlyExit`                         | `if A then begin …; … end` → `if not A then exit; …; …`        | as 1, and at least 2 statements                                       |
| 3   | `unnecessaryElse`                   | `if A then exit(1) else B` → `if A then exit(1); B`            | `then` ends with `exit` or `Error` with a text                        |
| 4   | `unnecessaryBeginEnd`               | `then begin X; end` → `then X`                                 | one statement, and no `else` would change its `if`                    |
| 5   | `booleanComparison`                 | `A = true` → `A`, `A <> true` → `not A`                        | `A` is one operand and the comparison stands alone; not for `Variant` |
| 6   | `returnCondition`                   | `if A then exit(true) else exit(false)` → `exit(A)`            | the procedure returns Boolean                                         |
| 7   | `negatedComparison`                 | `not (A = B)` → `A <> B`                                       | one comparison                                                        |
| 8   | `redundantStatements`               | removes `exit;` at the end, and empty statements in lists      | no comment on the line                                                |
| 9   | `oneStatementPerLine`, AL formatter | layout                                                         |                                                                       |
| 10  | `continueInLoop`                    | at the end of a loop: `if A then begin … end` → `if not A then continue; …` | `runtime` in app.json is 15.0 or later; setting `useContinue` (on) |
| 11  | `ifChainToCase`                     | `if X = 1 … else if X = 2 … else if X = 3` → `case X of`       | `X` is a variable of a simple type, 3 branches or more; setting `ifChainToCase` (off) |

Settings: `bcAlAnalyzer.readability.preview` (off), `.useContinue` (on), `.ifChainToCase` (off),
`.qualifyWith` (on).

The preview shows the result after the first build, including what AL Language changed; when the user
declines, the file is restored and saved. The project command has no preview: its result message
always offers Undo.

## Never changed

- Routines with directives inside, and bodies that are not understood completely.
- Places where a comment would be lost or moved to other code.
- `continue` (rule 10), and `else` after `Error` (rule 3), where the name can be something else: the
  object has a procedure or variable of that name, the code is inside `with`, or the object sees the
  names of a record from another file (page with `SourceTable`, codeunit with `TableNo`, extensions of
  tables and pages, reports, XMLports). A symbol named `Continue` wins over the statement in AL 18.1.
- Rules 1, 2 and 8 (`exit;`) in procedures with a **named** return value: Microsoft documents that
  `exit` without a value returns 0, and does not say what that means for a named value. Also in
  triggers with a return value.
- `if A then if B` → `if A and B`, `Count() > 0` → `not IsEmpty()`, unused variables, unreachable
  code, renaming and extracting procedures.

## Verification

- Before/after fixtures, and every result is stable when the command runs again.
- `same-behaviour.test.ts` runs random programs, with comments, `with` and CRLF, before and after in a
  small interpreter; every call must happen in the same order. Deliberate mistakes in the rules were
  caught by it.
- After every step, names, texts and comments must be the same and in the same order
  (`same-content.ts`). Otherwise the routine is not changed. A call behind `//` would disappear without
  a compiler error.
- A test codeunit with all rules was compiled with AL 18.1 before and after.

Not proven: how the server runs the code. In particular, that `continue` in `repeat … until` goes on
with the `until` condition is an assumption; Microsoft documents only that it proceeds to the next
iteration. That the build is green does not prove the same behaviour.

## Sources

- Rule 1: [if-not-find-then-exit](https://alguidelines.dev/docs/bestpractices/if-not-find-then-exit/)
  (community page in `microsoft/alguidelines`; not in CodeCop)
- Rule 3: [unnecessary-else](https://alguidelines.dev/docs/bestpractices/unnecessary-else/), rule 4:
  [begin-end](https://alguidelines.dev/docs/bestpractices/begin-end/) and CodeCop AA0005, rule 5:
  [unnecessary-truefalse](https://alguidelines.dev/docs/bestpractices/unnecessary-truefalse/),
  rule 11: CodeCop AA0022
- Parentheses (AA0008) and keyword case (AA0241) are left to the quick fixes of AL Language.
