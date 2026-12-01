# Testing and release checks

## CI (GitHub Actions, `.github/workflows/ci.yml`)

Runs on every push and pull request. It needs no secrets, no backend and no client data.

| Job | What it does |
| --- | --- |
| `unit` | `npm ci`, then `CI=true npm test -- --watchAll=false` (Jest). The time zone is pinned to America/Phoenix twice: the workflow sets `TZ: America/Phoenix` for every job (runners are UTC), and `npm test` sets `TZ=America/Phoenix` itself (POSIX shells on macOS and Linux). `test-support/phoenixEnvironment.js` only covers the two tests that opt in with a docblock pragma, so it is not the pin. |
| `build` | `CI=true npm run build`. CI mode turns lint warnings into errors. `REACT_APP_API_ENDPOINT` and `REACT_APP_GOOGLE_CLIENT_ID` are placeholders (`https://api.invalid`, `ci-placeholder.apps.googleusercontent.com`). |
| `e2e-lint` | `node --check` on every file under `e2e/`. Syntax only; it does not run Playwright. |

Two things behave differently in CI:

- `src/help/pageHelp.test.js` compares the generated page help with `../DS2_Backend/docs/platform/page-help.md`. The backend root is the sibling `../DS2_Backend`, or `DS2_BACKEND_DIR` if set. That one comparison is skipped only when `GITHUB_ACTIONS=true` and no backend root exists (and `DS2_BACKEND_DIR` is unset). Anywhere else, a missing backend checkout or a missing `docs/platform/page-help.md` fails the test.
- `src/hardcodedProductionConfig.guard.test.js` fails if `src/`, or an env file at the repo root (`.env`, `.env.production`, `.env.*`, except `*.local`), contains the production API host or a Google client ID. Both come from the build environment (`src/config.js`); `deploy.sh` passes the real values. `.gitignore` does not ignore `.env.production`, so that file would be committed.

The deploy gate requires the CI jobs by name: `unit`, `build`, `e2e-lint`.

## Local release gate

Run before a deploy, on a machine with the sibling `DS2_Backend` checkout:

- The full Playwright suite (`e2e/`) against the local sandbox.
- The same suite against the production copy.
- The page-help mirror check: `npm test -- --watchAll=false src/help` with `DS2_Backend` beside this checkout, so the comparison is not skipped.

## Deploys

A deploy needs both: CI green on the commit, and the local release gate passed. CI does not replace the Playwright suite, and the local gate does not replace CI.
