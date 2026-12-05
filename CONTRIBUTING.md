# Contributing

Thanks for helping. Bug reports and ideas go in the
[issues](https://github.com/vadimnov1/bc-al-analyzer/issues); a small AL snippet that shows the
problem helps most.

## Setup

You need Node 22 or later, VS Code 1.110 or later and the AL Language extension.

```
npm ci                    # install exactly what's in the lockfile
npm run compile           # typecheck + esbuild bundle
npm run watch             # incremental build for debugging
npm run test:unit         # node:test (fast)
npm run test:integration  # VS Code Extension Host tests (slow)
npm run lint              # eslint + prettier --check + tsc --noEmit
npm run format            # prettier --write
npm run package           # vsce package → *.vsix
```

To debug, start **Run Extension** from the Run and Debug panel. Don't press F5 in an AL file: AL
Language binds F5 to `AL: Publish`.

## Architecture

```
src/
  core/        Pure TypeScript: lexer, parser, model, analyzers, readability rules.
               Must not import 'vscode' and does no I/O.
  features/    VS Code adapters: commands, status bar, build check, AL Language quick fixes.
               They call core and render the results; no AL parsing in here.
  extension.ts activate/deactivate only.
```

- AL text is parsed once per document version, and every analyzer shares that parse.
- Every command that changes code runs its change through `BuildVerifier`
  (`src/features/build-verifier/`): build, change, build again, offer Undo.
- [docs/architecture.md](docs/architecture.md) has the details. Decisions are recorded in
  [docs/adr/](docs/adr/); add one when you change a boundary.

## Tests

- Write the test first: an AL fixture and its expected result, then watch the test fail.
- Unit tests (`test/unit`) mirror `src/core` and never load VS Code.
- Fixtures live in `test/fixtures/<analyzer-id>/<case>.al` with `<case>.expected.json`. Files named
  `*.crlf.al` keep their CRLF line endings.
- Integration tests (`test/integration`) run in the Extension Host. The `al-project` tests build a
  real AL project and need the AL Language extension.
- Build paths with `path.join`; the tests also run on Windows.

## AL gotchas

- Keywords and identifiers are case-insensitive.
- `RecordRef`, `RecordId` and `FieldRef` are not `Record`.
- Comments, strings and labels are never code.

## Pull requests

- One branch per change: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`.
- [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, imperative,
  72 characters at most. Scopes: `lexer`, `parser`, `model`, `analyzer`, `ui`, `ci`, `docs`.
- Done means: `npm run lint` and `npm run test:unit` pass, integration tests pass if `src/features`
  changed, `CHANGELOG.md` has an entry under **Unreleased**, and the docs describe the new behaviour.
- CI runs on Linux and Windows and must pass.

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
