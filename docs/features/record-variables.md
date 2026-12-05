# Feature: record-variables (M1)

- **Status:** rules decided by the product owner on 2026-11-28, implemented in M1

## Purpose

Show how many variables of type `Record` an AL file contains.

## Counting rules

Every source counts towards the file total. Each item keeps its category and flags.

| Source                                          | Category    | Counts as                        |
| ----------------------------------------------- | ----------- | -------------------------------- |
| Global variables (`var`, `protected var`)       | `global`    | 1 per name                       |
| Local variables of procedures and triggers      | `local`     | 1 per name                       |
| Procedure and trigger parameters                | `parameter` | 1 per name                       |
| Named return values                             | `return`    | 1                                |
| Implicit `Rec` / `xRec`                         | `implicit`  | 1 each, always where available   |
| Report and query dataitems                      | `dataitem`  | 1 each                           |
| XMLport table elements                          | `tableelement` | 1 each                        |

- `C1, C2: Record Customer` is 2 variables.
- `array[10] of Record X` is **1** variable. Its dimensions stay in the result.
- `temporary` records count, with a `temporary` flag.
- Implicit `Rec`/`xRec` count **whether or not the code uses them**, so procedure bodies are not
  needed.
- `#if` regions: **all branches count**, and the items carry a `conditional` flag.
- `RecordRef`, `RecordId`, `FieldRef` and text in comments, strings and labels never count.

## Dependency on Microsoft's AL Language extension

The extension must **not** work without `ms-dynamics-smb.al`. Declare it in
`extensionDependencies` and do not contribute the `al` language id ourselves. VS Code then installs
it together with ours and does not activate ours without it. Integration tests therefore need that
extension in the test VS Code, locally and in CI.

## Result

Totals per file, per object, per routine, per table and per category, plus the list of items with
name, table, category, flags and position.

## UI

- Command `BC AL Analyzer: Count Record Variables` shows the file total and the breakdown.
- Status bar item with the file total for the active AL editor.
- Setting to turn the status bar item off.

## Where implicit records come from

| Object                           | Counted       | Table                                     |
| -------------------------------- | ------------- | ----------------------------------------- |
| `table`                          | `Rec`, `xRec` | the table itself                          |
| `tableextension`                 | `Rec`, `xRec` | the extended table                        |
| `page` with `SourceTable`        | `Rec`, `xRec` | `SourceTable`                             |
| `pageextension`                  | `Rec`, `xRec` | unknown, the base page is in another file |
| request page with `SourceTable`  | `Rec`, `xRec` | `SourceTable`                             |
| `codeunit` with `TableNo`        | `Rec`         | `TableNo`                                 |

- The table was checked with the AL 18.1 compiler. In a codeunit `Rec` exists only inside `OnRun`.
- A `pageextension` always counts, although its base page may have no source table.
- `temporary` on implicit records comes from `SourceTableTemporary`, on report dataitems and
  XMLport table elements from `UseTemporary`.
- Alternative object headers in `#if` branches are one object. If the branches name different
  source tables, the object still has one `Rec`, with the table of the first one found.
- Query dataitems count by decision of the product owner, although the compiler does not treat them as
  variables (AL0118).
- `byTable` groups by the name as written, ignoring case: `Customer`, `18` and
  `Microsoft.Sales.Customer.Customer` are three entries.

## Verification

- `compiled-showcase.al` compiles with AL 18.1 in both `#if` configurations. A manual count of it
  (34) equals the result, item by item.
- AL source inside the BC 26.5 symbol packages (9,416 files): 103,847 declared records, identical
  to an independent regex count on every file; no parse diagnostics; about 12,000 lines in 60 ms.
  That check did not involve the compiler and does not cover implicit records and dataitems.

## Out of scope

Unused variables, workspace-wide statistics, settings for which categories count, CodeLens.
