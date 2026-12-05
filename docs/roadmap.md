# Roadmap

## M0: Scaffold (done)

Goal: an empty but fully wired extension that builds, tests, lints and packages locally and in CI.

- [x] `package.json` (name `bc-al-analyzer`, publisher `bc-al-tools`, `engines.vscode`,
      `activationEvents: onLanguage:al`, npm scripts)
- [x] `tsconfig.json` (strict, ES2022, module resolution `Bundler`), `esbuild.mjs`
- [x] ESLint flat config + typescript-eslint, Prettier config, `.prettierignore`
- [x] Unit tests with `node:test` (`test/unit/**`), see ADR 0003
- [x] `@vscode/test-cli` config (`.vscode-test.mjs`) and a smoke integration test
- [x] `.vscode/launch.json` ("Run Extension", "Extension Tests") and `.vscode/tasks.json` (watch)
- [x] `src/extension.ts` with empty `activate`/`deactivate`, plus `src/core/` and `src/features/`
      skeleton folders
- [x] `.vscodeignore` (ship only `dist/`, `README.md`, `CHANGELOG.md`, `LICENSE`, icon)
- [x] Uncomment the `npm` ecosystem in `.github/dependabot.yml`
- [x] CI green on the first PR. The `format-ts.sh` hook formats an edited `.ts` file.

## M1: Record variable counter (MVP)

- [x] Spec [features/record-variables.md](features/record-variables.md)
- [x] Declare `ms-dynamics-smb.al` in `extensionDependencies` and install it for integration tests
      (locally and in CI)
- [x] Lexer: identifiers, quoted identifiers, strings, comments, numbers, punctuation, preprocessor
- [x] Parser: object header, `var` / `protected var` sections, procedures and triggers (signature +
      locals), body skipping, error recovery
- [x] Analyzer `record-variables`: total, per scope (incl. parameters, return values, implicit
      `Rec`/`xRec`, dataitems), per object, per routine, per table, temporary and array flags
- [x] Command `BC AL Analyzer: Count Record Variables` (shows the result)
- [x] Status bar item for the active `.al` editor (setting to turn it off)
- [x] Fixtures for every edge case in the AL reference
- [x] Release v0.1.0 as a `.vsix` on GitHub Releases

## M2: Build verification (before the first code-changing command)

Design: [adr/0004](adr/0004-verify-code-changes-with-al-language.md).

- [x] Spike on a real AL project: answer the open risks in ADR 0004, then confirm or replace it
- [x] `BuildVerifier` in `src/features/`: build, change, build, compare, undo
- [x] Outcomes `ok`, `newErrors`, `couldNotVerify`

## M3: Improve readability

- [x] Spec [features/improve-readability.md](features/improve-readability.md) with the approved rules
- [x] Statement parser for routine bodies
- [x] Rules with before/after fixtures
- [x] Commands for the routine at the cursor and for the object, through `BuildVerifier`

## M4: Qualify `with` and the whole project

Design: [adr/0006](adr/0006-run-al-language-code-actions.md).

- [x] Spike: run AL Language's `with` quick fixes from our command (AL 18.1)
- [x] Spec [features/qualify-with.md](features/qualify-with.md)
- [x] `BuildVerifier` verifies and undoes changes of several files
- [x] Improve Readability of Project
- [x] Integration tests on a real AL project built by AL Language

## M5: Visual Studio Marketplace

- [x] Publisher `bc-al-tools`, MIT license, icon, Preview flag
- [x] Public repository
- [x] `release.yml` publishes the tagged `.vsix` with Trusted Publishing (OIDC, no stored secret)
- [x] First Marketplace release (0.3.0)

## Later (ideas, unordered)

- Per-table breakdown in a tree view, for the file and the workspace
- Unused Record variables (needs statement parsing)
- Temporary vs. persistent records. Flag `Record` parameters passed by value (a copy).
- CodeLens with counts per procedure
- Workspace statistics: objects by type, ID ranges, largest objects
- Settings for which scopes count
- A standalone AL compiler in CI that compiles the AL fixtures
