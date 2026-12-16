# Reviewing or extending an existing test suite

The question is: when this suite is green, does that mean that the product works?

## Look without touching

A test suite holds live credentials and can change real data. So:

- Read the configuration first: which environments exist, which one is the default, and what a plain `npm test` would do there.
- List only the names in `.env*` files, never the values. Don't open saved logins (`.auth`, `storageState`), and never repeat a password or code in a report.
- Don't run the tests against a real environment unless the user says so. A type check and a dry run need no network. Formatters in the project's configuration may overwrite old results, so do the dry run in a copy with made-up settings.

```
npx tsc --noEmit
npx cucumber-js --dry-run --format summary      # repeat with --profile <name> for each profile
```

## What to check

**Tests that cannot fail.** These matter most, because they give false confidence. For each `Then` step ask: what would the product have to do to turn this red?

| Pattern | Why it can't fail |
|---|---|
| `.catch(() => null)` or an empty `catch` around the thing being checked, then `if (response) { ... }` | When the response never comes, the check is skipped |
| `waitForResponse(r => r.url().includes('x') \|\| r.status() === 200)` | Any successful request satisfies it |
| A step that promises an API status, but checks only a message on the page | The name claims more than the test proves |
| "Records are displayed" that also accepts "No data" | An empty table passes |
| A loop over items without first checking that there are any | Zero items means zero checks |
| A responsive test that only checks that a heading is visible | Cut-off content and sideways scrolling go unnoticed |
| A profile, tag or path that matches nothing | Cucumber runs 0 scenarios and exits with success |
| An expected value copied from a known bug (a misspelt label) | The test protects the bug |

**Tests that fail for the wrong reason.** Fixed dates that have passed, `waitForTimeout`, `isVisible()` used as an assertion (it doesn't wait), `click({ force: true })`, positional locators (`nth`, generated ids), data that one run uses up, and scenarios that rely on order. If failure screenshots or old results exist, count the failures per scenario: one that fails in every run needs attention first.

**Safety.** Scenarios that approve, send, transfer or delete, combined with a command that points at production. Credentials or one-time codes in code, features or reports. Saved sessions that `.gitignore` misses. Real customer data.

**Reports.** Do the numbers match the result file? Does each scenario that keeps failing appear in a report? A pass rate that leaves out failed or blocked tests is wrong. If every run overwrites one results file, the evidence for earlier reports is gone.

**Structure.** Copied helpers, page objects over about 500 lines, unused files, debugging scripts beside the suite, and the same flow automated twice.

Also say what is good, briefly, so that nobody "fixes" it.

## Extending it

Match what is there: folder names, world class, step wording, report folders and environment switch. Reuse existing steps, and search for them first, because two definitions that match one step make it ambiguous. Suggest improvements separately instead of mixing them into the change.

The report builder reads any Cucumber JSON file:

```
npx -y tsx <skill>/assets/template/tools/build-report.mts --findings findings.json --results reports/cucumber-report.json --out <folder>
```

If the team keeps a report folder per module (test plan, test cases, bug report, summary), keep doing that and put the generated report next to them. To update such reports automatically after each run, read [module-reports.md](module-reports.md).

## CI, data safety and coverage labels

- Distinguish a Cucumber dry run from a real browser run. A dry run checks that steps resolve; it does not prove that the application works. If CI credentials or a target environment are unavailable, report the browser run as skipped, not passed.
- Separate read-only smoke checks from scenarios that create or change durable state. Mark mutating scenarios with the project's convention (for example, @mutating) and exclude them from read-only profiles. Consider uploads, draft creation, and retries when classifying a scenario; use dedicated test data or cleanup for repeatable writes.
- A resized browser viewport checks responsive web layout. It does not establish native Android or iOS behavior; name device coverage only when real or emulated devices were exercised.
- A single browser-observed response time is a measurement, not a load test. For repeated API measurements, report sample count and p50/p95/p99; load testing also needs throughput, error rate, a defined traffic profile, and explicit authorization for the target and load.
- Review screenshots, traces, API evidence, and test output for personal data, user identifiers, tokens, and environment details before sharing or uploading them. Keep credentials in runtime environment configuration, never in features or reports.
- Keep read-only production checks isolated from UAT mutations. Do not treat TEST_ENV=prod or a profile name as proof that its scenarios are safe; inspect their actual effects.

For containerized execution, read [containerized-runners.md](containerized-runners.md).
