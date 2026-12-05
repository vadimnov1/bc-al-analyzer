# ADR 0001: Pure TypeScript core with an analyzer registry

- **Status:** Proposed
- **Date:** 2026-11-28

## Context

The extension starts with one metric (counting Record variables) but is expected to grow into many
analyses and UI surfaces. VS Code integration tests are slow, while pure unit tests are fast.

## Decision

- All AL understanding (lexing, parsing, model, analyses) lives in `src/core/`, which must not
  import `vscode` or perform I/O.
- Each analysis is an `Analyzer` (`AlFile → Result`) in its own file, registered in
  `src/core/analyzers/index.ts`.
- `src/features/` adapts results to VS Code UI. A per-document cache (`uri + version`) makes sure
  each file is parsed once and the result is shared by every analyzer.

## Consequences

- Most tests are fast unit tests over AL fixtures.
- New analyses don't touch the existing ones. The core could later power a CLI or CI checker.
- Something extra is needed to map core positions to `vscode.Range` in `features/`.
