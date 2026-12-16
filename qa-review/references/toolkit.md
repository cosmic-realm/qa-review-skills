# What the template contains

Everything is TypeScript in strict mode. Look here before you write a helper, because it may exist.

## Tools

| Tool | Does |
|---|---|
| `@cucumber/cucumber` | Runs the Gherkin scenarios, with profiles and tags |
| `@playwright/test` | Drives the browser, sends API requests and provides `expect` |
| `@axe-core/playwright` | Finds accessibility problems |
| `ajv`, `ajv-formats` | Check API responses against JSON schemas |
| `exceljs` | Reads Excel and CSV files |
| `cross-env` | Sets variables in npm scripts on Windows, macOS and Linux |
| `tsx`, `typescript` | Run and type-check TypeScript. `tsx` does the job of `ts-node` |

`.env` files are read by Node itself, so `dotenv` isn't needed.

## Modules

| Need | Use |
|---|---|
| Several environments | `.env.uat`, `.env.sit` and so on, chosen with `TEST_ENV=uat`. A name without a file is refused |
| Production | With `TEST_ENV=prod` only scenarios tagged `@prodsafe` run. Tag only those that change nothing |
| Sign in once, with a one-time code if needed | Fill in `src/support/sign-in.ts` using a page object. The session is reused for 2 hours. Tag login scenarios `@noauth`, and call `forgetSession()` after a scenario that signs out |
| API calls made by the page | `this.traffic.callsTo('/orders')`, or the steps in `traffic.steps.ts` for status, headers and time |
| API calls made by the test | `this.api`, see `references/bdd.md` |
| Page against API | Compare what a list or dropdown shows with `json` from `this.traffic.callsTo(...)` |
| Excel or CSV | `readSheet` and `column` in `src/data/spreadsheet.ts`. Keep files and lookup JSON in `test-data/` |
| Downloaded file | `const download = this.page.waitForEvent('download')` before the click, `saveAs` with the suggested name, then `readSheet` |
| Uploaded file | `locator.setInputFiles('test-data/file.xlsx')` |
| Phones | Tag `@mobile` for an emulated iPhone |
| Screen sizes | `the page fits a screen of 375 by 667`. It fails when the page scrolls sideways |
| Short messages (toasts) | Start `expect(toast).toBeVisible()` before the click, and await it after, because the message may be gone by then |
| Record locators | `npm run record -- <url>`, then turn the result into a page object |

## Commands

```
npm test                   npm run test:smoke        npm run test:headed
npm run test:web           npm run test:api          npx cross-env TEST_ENV=uat npm test
npm run report             npm run record -- <url>
```

A run that selects no scenarios fails, so a wrong tag or path can't pass for success.

## One set of documents per module

Large products are easier to follow with one folder per module. Keep a `findings.json` and the results of that module together:

```
npx cucumber-js --tags @orders
npx tsx tools/build-report.mts --findings qa-reports/orders/findings.json --out qa-reports/orders
```

Copy `reports/cucumber.json` into the module's folder and pass it with `--results` if you may need to build that report again, because the next run replaces it.

The report is made by `tools/report/`: `data.mts` reads and checks, `page.mts` lays out, `style.css` and `app.js` run in the browser. Change the colours at the top of `style.css` to match a client's brand. `npx tsx tools/md-to-html.mts <file.md> --out <folder>` turns a Markdown file that the user already has into a page in the same style.
