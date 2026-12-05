# ADR 0006: Run AL Language's code actions, and verify changes of several files

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

The product owner wants Improve Readability to qualify `with` statements (M4). AL Language already
offers quick fixes for that (AL0604 to AL0607), for one place, an object, a document, a project or the
workspace. Writing our own would need symbols of other objects (which names belong to the record),
which our parser does not have. The product owner also wants a command for the whole project, so a
change can touch many files.

A spike with AL 18.1 in an isolated VS Code (2026-12-05) found:

- `vscode.executeCodeActionProvider(uri, range)` at the range of the diagnostic returns AL Language's
  actions. They carry no `edit`; their command is `al/runCodeAction` with `{ fileName, selection,
  identifier, wantsTextChanges }`. `identifier` encodes the scope: `X`, `X_all` (implicit only,
  object), `XDocument`, `XProject`, `XWorkspace`.
- Running the command applies the edit to the documents, unsaved, as one undo step per document. A
  file that is not open is opened in the background. **The command's promise never resolves**, also
  after the edit, and AL Language keeps working.
- Hidden diagnostics (AL0605, AL0607) are reported to VS Code with severity Hint. Diagnostics of
  files that are not open appear only after a build.
- Fixing one place at a time from the end of a file to its start works without waiting for new
  diagnostics: the places before do not move.
- A minimal AL project without any symbols builds, so the integration test can use a real project.

## Decision

- `src/features/al-language/` holds the only code that runs AL Language's code actions. Like
  `al.package` (ADR 0004), the command name and its argument shape stay in one place. It runs a
  command without awaiting it, and waits for document changes until they are quiet, with a timeout.
- Which places to fix, in which order and at which scope is decided in core
  (`src/core/readability/with-fixes.ts`) from diagnostic codes and offsets.
- A change for `BuildVerifier` now returns the documents it changed. It can take a while (quick
  fixes, a preview), so observing all changes would also catch what the user types meanwhile.
  `BuildVerifier` saves all other documents before the first build and again just before the
  change, so the saved file is the text before. After the change it saves the other changed
  documents without formatting and waits for the compiler to notice. Undo restores every changed
  document, only when none of them was edited since, and saves them: the change was saved, so the
  undo is saved, too. (Before, Undo left the one document unsaved.)
- The quick fixes count only changes of AL files that the request covers, and stop waiting on
  Cancel or when AL Language rejects the command.
- A preview runs inside the verified change. When the user edits the document during the preview,
  nothing more is changed, the quick fixes stay unsaved, and the user is told.
- The rule "nothing else may call AL Language commands" now names `src/features/al-language/` next to
  `BuildVerifier`.

## Consequences

- If AL Language changes the command or the identifiers, the quick fixes are not found and the
  command reports that nothing was qualified; nothing breaks.
- A change of many files keeps one Undo in our message, but editor undo works per file and per quick
  fix.
- The before and after text of every changed file is kept in memory until the result message is gone.
