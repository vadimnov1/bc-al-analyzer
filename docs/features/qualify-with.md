# Feature: qualify-with (M4)

- **Status:** decided by the product owner on 2026-12-05
- **Design:** [ADR 0006](../adr/0006-run-al-language-code-actions.md)

## Purpose

`with` statements are deprecated, both the explicit `with X do` and the implicit `with` of `Rec` in
pages, table-bound codeunits and the like. AL Language already has quick fixes that qualify the
names. Improve Readability runs those quick fixes first, so that the user gets both in one command and
the build checks the result. We do not rewrite `with` ourselves.

## Diagnostics

| Code     | Meaning       | Severity                                 |
| -------- | ------------- | ---------------------------------------- |
| `AL0604` | implicit with | warning, when `target` is `Cloud`        |
| `AL0605` | implicit with | hidden (shown as a hint), other targets  |
| `AL0606` | `with` statement | warning, when `target` is `Cloud`     |
| `AL0607` | `with` statement | hidden (shown as a hint), other targets |

Hidden diagnostics are reported to VS Code, too. Without the diagnostic there is no quick fix, so
code without one is left alone (for example when the project has `NoImplicitWith`).

## Which quick fix, per command

| Command                          | Implicit `with`                                          | `with` statement                             |
| -------------------------------- | -------------------------------------------------------- | -------------------------------------------- |
| Improve Readability of Procedure | every occurrence in the routine, one by one              | every statement in the routine, one by one   |
| Improve Readability of Object    | "All occurrences in this object"                         | every statement in the object, one by one    |
| Improve Readability of Project   | "… in the project"                                        | "… in the project"                           |

- One-by-one fixes run from the end of the routine or object to the start, so the positions that are
  still to do do not move. A nested `with` is fixed before the one around it.
- After a fix for a whole object or project the diagnostics are read again, and what is left is done
  in the next round. At most 5 rounds that change something. Right after a build AL Language may not offer
  the quick fixes yet, so a round that changes nothing waits for the diagnostics and is tried again,
  twice at most.
- What AL Language writes is kept as it is, including `#pragma implicitwith disable` / `restore`
  around an object.
- The workspace scope of AL Language is never used.

## Order and verification

1. Build (BuildVerifier, ADR 0004).
2. Qualify `with` (this feature).
3. The rules of [Improve Readability](improve-readability.md) on the result. Rules 3 and 10 skip code
   inside `with`, so they now find more.
4. Build again, compare the errors, offer Undo. Undo restores every file that the command changed.

Editor undo may need several steps after `with` was qualified, because each quick fix of AL Language is
an undo step of its own. The Undo button of the result message restores everything at once.

## Settings

- `bcAlAnalyzer.readability.qualifyWith` (boolean, default **true**): run the `with` quick fixes of
  AL Language in Improve Readability.

## Out of scope

- Adding `NoImplicitWith` to app.json, or removing the pragmas.
- The workspace scope (several projects).
- Any rewrite of `with` by our own code.

## Tests

The integration tests run against a real AL project, `test/fixtures/qualify-with/project`, built by
AL Language; it needs no symbols. The expected files are in `test/fixtures/qualify-with/after`. One
file is stored with CRLF (`*.crlf.al`).

## Not proven

`al/runCodeAction` is not a documented API. Measured with AL 18.1 (2026-12-05):

- `vscode.executeCodeActionProvider` at the range of the diagnostic returns code actions whose command
  is `al/runCodeAction`, with an argument `identifier`: `X` for one place, `X_all` for the object
  (implicit only), `XDocument`, `XProject`, `XWorkspace`. `X` is `Rec`, or the record variable.
- The command applies its edit to the open document (or opens it in the background), unsaved. Its
  promise never resolves, so we wait for the document to change.
- Diagnostics of files that are not open appear only after a build.
