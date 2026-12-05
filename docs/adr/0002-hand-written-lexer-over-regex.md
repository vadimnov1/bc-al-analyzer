# ADR 0002: Hand-written lexer and parser instead of regex matching

- **Status:** Proposed
- **Date:** 2026-11-28

## Context

The quickest way to count `Record` variables would be a regex such as `/:\s*Record\s/gi`. That
gives wrong answers for commented-out code, labels and strings that contain "Record", and
`RecordRef`/`RecordId` near-misses. It also gives no scope information (global, local,
parameter) and no reuse for future analyses.

Alternatives considered:
- **Regex over raw text:** rejected for the reasons above.
- **Microsoft AL Language extension / compiler APIs:** no stable public API for extensions to
  consume a syntax tree. It would also add a heavy dependency.
- **Parser generator (e.g. Tree-sitter, Chevrotain):** viable later. For now it's extra tooling
  and grammar work for a subset of AL.

## Decision

Write a small, fault-tolerant, hand-written lexer and a recursive-descent parser that models
only what the analyzers need. Skip procedure bodies until an analyzer needs them.

## Consequences

- Correct handling of comments, strings, quoted identifiers and casing from day one.
- Grammar coverage grows one fixture at a time. Unknown syntax is skipped with recovery, not a
  crash.
- If the coverage needed later becomes large, revisit with a new ADR (Tree-sitter AL grammar).
