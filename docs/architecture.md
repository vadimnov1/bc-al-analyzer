# Architecture

## Goals

1. Add a new analysis **without touching** existing ones.
2. Parse each AL file **once per document version**. All analyzers share that parse.
3. Keep the AL logic in **pure TypeScript**, so it's fast to unit-test and reusable outside VS Code
   (for example a CLI or CI linter later).
4. Never block or crash the extension host, even on half-typed code.

## Pipeline

```
 AL text ──► Lexer ──► Tokens ──► Parser ──► AlFile (model) ──► Analyzers ──► Results ──► Features (UI)
 └──────────────────────────── src/core (pure) ───────────────────────────────┘          src/features
                                       ▲
                    DocumentModelCache (uri + version → AlFile), lives in src/features
```

| Layer        | Location                | Knows `vscode`? | Responsibility                                          |
| ------------ | ----------------------- | --------------- | ------------------------------------------------------- |
| Lexer        | `src/core/lexer/`       | no              | Tokens with positions. Comments and strings are their own token kinds. |
| Parser       | `src/core/parser/`      | no              | Builds `AlFile`. Recovers from errors and emits `ParseDiagnostic`s. |
| Model        | `src/core/model/`       | no              | Immutable types describing objects, variables, procedures. |
| Analyzers    | `src/core/analyzers/`   | no              | `AlFile → Result`. One per file, listed in `index.ts`.  |
| Features     | `src/features/`         | yes             | Commands, status bar, CodeLens, diagnostics, views.     |
| Entry point  | `src/extension.ts`      | yes             | Wires features. Owns `context.subscriptions`.           |

## Model

Defined in `src/core/model/al-file.ts`: an `AlFile` holds objects, an `AlObject` holds globals,
routines, dataitems and the tables behind its implicit records. Every node has a span, and
`inConditionalRegion` marks code inside `#if`.

`#if`: the file is parsed once per *view*, the text the compiler sees for one set of symbols. The
fewest views that contain every branch are built (`conditional-views.ts`) and joined by source
position (`merge-views.ts`), so code split over branches is always well-formed for the parser.

The parser models **only** what at least one analyzer needs. Procedure bodies are skipped (but
balanced on `begin`/`end`) until an analyzer needs statements.

## Analyzer contract

```ts
interface Analyzer<TResult> {
  readonly id: string;          // kebab-case, matches the fixture folder
  readonly title: string;
  analyze(file: AlFile): TResult;
}
```

- Analyzers are pure and fast and never parse. `src/core/analyzers/index.ts` exports the registry.
- Features choose which analyzer results to render. One analyzer may feed several UI surfaces.

## Extension points (planned)

| Surface            | Use for                                         |
| ------------------ | ----------------------------------------------- |
| Command + message  | M1: "Count Record variables" on the active file |
| Status bar item    | Live summary for the active AL editor           |
| CodeLens           | Per-object or per-procedure counts              |
| Diagnostics        | Rule-style findings (for example unused Record variables) |
| Tree view          | Workspace-wide breakdowns                       |

## Commands that change AL code

They run their change through the `BuildVerifier` service in `src/features/build-verifier/`, which
builds before and after it and can undo it. The change itself is computed in `src/core`.
Improve Readability is the first one: `src/core/statements/` and `src/core/readability/`,
[ADR 0005](adr/0005-text-edits-on-a-strict-statement-tree.md). For verification see [ADR 0004](adr/0004-verify-code-changes-with-al-language.md).

A change may also come from AL Language: `src/features/al-language/` runs its quick fixes, and core
decides which ones (`src/core/readability/with-fixes.ts`). `BuildVerifier` records every file that
a change edits, saves them, builds once and undoes them together
([ADR 0006](adr/0006-run-al-language-code-actions.md)).

## Decisions

See [adr/](adr/). Add a new ADR whenever a boundary, dependency or core data shape changes.
