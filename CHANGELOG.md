# Changelog

All notable changes to this extension are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

## [0.3.0] - 2026-12-06

### Added

- Command Improve Readability of Project: every AL file of the project of the active file, with one
  build and one Undo for all files.
- Improve Readability first runs AL Language's quick fixes for `with` (AL0604 to AL0607), for the
  procedure, the object or the project. Setting `bcAlAnalyzer.readability.qualifyWith` (on).
- Published on the Visual Studio Marketplace as a preview, under the MIT license.

### Changed

- The preview of Improve Readability appears after the first build, so that it shows the quick
  fixes of AL Language, too.
- Undo after a code change saves the restored files, as the change itself was saved.

## [0.2.0] - 2026-11-29

### Added

- Commands Improve Readability of Procedure and Improve Readability of Object. They build the project
  afterwards and offer to undo. Settings: `bcAlAnalyzer.readability.preview`, `.useContinue` and
  `.ifChainToCase`.

## [0.1.0] - 2026-11-29

### Added

- Command and status bar item that count the Record variables of the active AL file. The setting
  `bcAlAnalyzer.statusBar.enabled` turns the item off.
- Dependency on Microsoft's AL Language extension.
- Project scaffolding: docs and CI.
- Extension skeleton with build, lint, unit and integration tests, and VSIX packaging.
