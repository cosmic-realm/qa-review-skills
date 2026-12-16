# QA tests

BDD web and API tests built with Cucumber, Playwright and TypeScript.

## Run

```
npm install
npm run browsers          # first time only
npm test                  # or test:web, test:api, test:smoke
npm run test:headed       # watch the browser
npm run report            # writes reports/report.html, one file to share
```

For another environment, create `.env.uat` and run `npx cross-env TEST_ENV=uat npm test`. With `TEST_ENV=prod`, only scenarios tagged `@prodsafe` run.

Settings live in `.env`; `.env.example` lists them all. `npm test` exits with an error when a scenario fails. `npm run report` still works after that.

## Layout

| Path | Holds |
|---|---|
| `features/web`, `features/api` | Scenarios in business language |
| `src/pages` | Page objects: locators and actions |
| `src/api` | API client, endpoint clients and JSON schemas |
| `src/steps` | Thin glue between scenarios and the code above |
| `src/support` | Per-scenario state, browser set-up, sign-in and evidence capture |
| `src/data`, `test-data` | Excel and CSV reader, and test files |
| `src/config` | Environment settings |
| `tools` | Site and API discovery, report builder |
| `findings.json` | Reviewed findings that feed the report |

API calls that change data are refused unless `ALLOW_WRITES=true`.
