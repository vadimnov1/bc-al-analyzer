## What & why

<!-- One or two sentences. Link the issue if there is one: Closes #123 -->

## How to verify

<!-- Which fixture, command or steps show the change working? -->

## Checklist

- [ ] `npm run lint` and `npm run test:unit` pass
- [ ] Integration tests pass (if `src/features/` changed)
- [ ] New or changed behaviour has an AL fixture (bug fixes have a regression fixture)
- [ ] `src/core/` still has no `vscode` import
- [ ] `CHANGELOG.md` → Unreleased updated (for user-visible changes)
- [ ] Docs or ADR updated (if architecture or behaviour changed)
