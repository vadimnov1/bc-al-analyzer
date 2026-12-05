# ADR 0005: Code changes are text edits on a strict statement tree

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Improving readability needs the statements of a routine, which the tolerant parser skips. Changing
code has other demands than analyzing it: a half-understood body must not be touched, and comments
and formatting must survive.

## Decision

- `src/core/statements/` parses one routine body **strictly**. Any problem, or a directive inside,
  means that the body is not changed. The tolerant parser stays as it is and finds the routines.
- The tree holds token indexes, not text. A rule (`src/core/readability/rules/`) is a pure function
  from the tree to small text edits, so everything it does not touch stays byte for byte.
- After each rule the new text is parsed again. Rules run in a fixed order until none applies; edits
  of one rule that do not touch each other are applied together.
- Rules have no types of tables or other objects. A rule that needs a type works only with variables
  declared in the same file.

## Consequences

- A rule is easy to add and to test on text.
- Behaviour is checked by running random programs before and after (`same-behaviour.test.ts`). A new
  rule has to be reachable by its generator; the test fails otherwise.
- Expressions are only split at operators, not parsed into a tree.
