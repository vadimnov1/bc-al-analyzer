# ADR 0003: node:test instead of Vitest for unit tests

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Vitest 5 depends on Vite 8, which needs the native `rolldown` module. The dev machine runs Windows
Smart App Control, which blocked that unsigned and very new binary (`ERR_DLOPEN_FAILED: An
Application Control policy has blocked this file`), so unit tests could not run locally. A later
release could be blocked the same way after any update.

Alternatives considered:
- **Vitest in CI only:** rejected, test-first work needs fast local tests.
- **Turning Smart App Control off:** rejected, it weakens the whole machine.

## Decision

Bundle `test/unit/**/*.test.ts` with esbuild (already used for the extension) into `out/unit` and
run the result with Node's built-in test runner and `node:assert/strict`.

## Consequences

- No test framework dependency and no native module for unit tests.
- No `it.each`; table-driven tests are plain loops.
- esbuild is itself a native executable. It runs today, but an update could be blocked as well.
- Fixture paths are resolved from the repository root (`process.cwd()`), because the tests run
  from `out/`.
