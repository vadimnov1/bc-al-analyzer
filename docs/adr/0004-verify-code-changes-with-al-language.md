# ADR 0004: Verify code-changing commands with Microsoft's AL Language extension

- **Status:** Accepted; revised after the M2 spike on 2026-11-29
- **Date:** 2026-11-28

## Context

Future commands will change AL code. After such a command the user must know whether the project
still compiles. The extension already depends on `ms-dynamics-smb.al`, which contains the compiler.

Options, from inspecting AL Language 18.1 (no build was run):

1. **VS Code diagnostics** (`vscode.languages.getDiagnostics`): stable VS Code API, fast, builds
   nothing. Results arrive with a delay and may be incomplete if AL only analyzes open files.
2. **Build through AL Language:** the `al.package` command or the `al_build` language model tool,
   which by its description returns diagnostics. A real compile with the project settings, but
   slower, and it produces an `.app`. Apparently not documented as an API for other extensions.
3. **Running `bin/alc.exe` directly:** full control, but the path and options are internal, and it
   needs a .NET runtime (not installed system-wide on the dev machine, so `alc.exe` did not start).

## Decision

- Keep `ms-dynamics-smb.al` in `extensionDependencies`.
- Every command that changes AL code goes through one `BuildVerifier` service in `src/features/`.
  Read-only commands, such as the Record counter, do not use it. `src/core` knows nothing about the
  compiler.
- **Option 2 decides:** build before and after every code-changing command. Option 1 only explains
  what broke. Option 3 is a fallback.
- Flow: build → remember the errors if it failed → change the document as **one undo step** → build
  again → on failure compare the errors → offer to undo.
- The outcome is one of `ok`, `newErrors` or `couldNotVerify` (the project did not build before the
  change either, or the compiler did not answer). `couldNotVerify` is never reported as success or
  as the command's fault.

## Consequences

- If Microsoft changes something, only `BuildVerifier` changes.
- Compiling proves syntax and types, not logic. Code-changing commands still need before/after
  fixtures.
- The own lexer and parser stay (ADR 0002). We know of no stable API to AL Language's syntax tree.
- Compiling AL fixtures in CI needs a standalone compiler without VS Code. That is a later item.

## Findings of the spike (2026-11-29, AL 18.1, isolated VS Code)

- `vscode.commands.executeCommand('al.package')` works from outside AL Language, without a prompt. It
  resolves after the build with `{ success: true }` or `{ success: false, error: 'Build failed' }`.
- It sees an edit immediately, also an unsaved one: 6 of 6 wrong edits were rejected, with delays
  from 0 to 5 seconds, and 6 of 6 corrections accepted.
- Changes of **other** files that were just saved are not seen at once, so they are saved first and
  the build waits 3 seconds. The own save happens without formatting; otherwise format-on-save would
  change the whole file as a second undo step.
- It builds the project of the active editor, so the document is shown before each build. Without an
  open project it waits for the user, so it is not called then.
- It saves the edited document itself and writes the `.app`. The first build takes seconds, the next ones 0.1 to
  0.4 seconds in a small project.
- Diagnostics lag 1 to 2 seconds behind and are empty right after a failed build. This is why the
  build decides.
- AL Language got its own .NET runtime; none is installed system-wide.

Not examined: errors in unopened files, missing symbols (reported as `couldNotVerify`, because the
build before the change fails too), multi-root workspaces, large projects.
