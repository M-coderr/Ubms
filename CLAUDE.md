# uBMS — notes for Claude Code

## Branches (read first)

The repository has exactly two long-lived branches:

- **`main`** — stable, tested code. It is the default branch, so every new chat starts from it.
- **`beta`** — features being tested. New work goes here first; once the owner confirms it works, `beta` is merged into `main`.

Every chat must work on the latest code, not an old copy:

1. **At the start of every chat**, bring the working branch up to date with `beta` (it is always at or ahead of `main`):
   `git fetch origin beta && git merge --no-edit FETCH_HEAD`
2. **When the work is done and tests pass** (`npm test`), merge it into `beta` and push `beta`, so the next chat sees it:
   `git fetch origin beta && git checkout beta && git merge --ff-only FETCH_HEAD && git merge --no-edit <work-branch> && git push origin beta`
3. **Only when the owner says a feature is tested**, move it to `main`:
   `git checkout main && git merge --ff-only origin/main && git merge --no-edit origin/beta && git push origin main`

Never leave finished work only on a `claude/...` branch, and do not create other long-lived branches. Delete a `claude/...` branch after it is merged into `beta`.

## Project

- Version, feature list and architecture: `STATUS.md`, `README.md`; change history: `LOG.md` (newest first). Update all three when shipping a version.
- Server: Node.js 22.13+ with built-in SQLite (`server/`), started by `start-ubms.bat` (which runs `update-ubms.bat` = `git pull --ff-only` of the current branch first, so the owner updates by restarting it); front end is React (`js/`); the server turns the JSX screens into plain JavaScript when they are requested (`compileScreen` in `server/app.js`).
- New Tailwind class names need `npm run build:css` (there is no CDN copy).
- Tests: `npm test` (runs `server/tests/*.test.js`).
