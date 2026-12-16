---
name: qa-review
description: Senior QA engineer workflow for reviewing and testing websites, REST APIs, requirements, user stories, test cases and code changes. Opens a live site in a real browser, finds the REST APIs it calls, builds a well-structured Playwright + Cucumber BDD project in TypeScript, runs it, and delivers one polished, animated HTML report with a release decision for managers and clients and full evidence for developers. Use this skill whenever the user gives a URL or pasted text and wants it tested, QA'd, checked for bugs or reviewed for quality, even if they never say "QA". Also use it for Playwright or Cucumber/Gherkin test suites, API testing, discovering a site's endpoints, acceptance criteria or test case review, test coverage gaps, reviewing a diff from a tester's angle, reviewing or extending an existing automation project, finding trusted QA tools on GitHub, automating or speeding up a combined test report, and any request for a test report or bug report.
---

# QA review

Find the problems that matter, prove each one, and report them so that a developer can act without asking questions.

## Choose the route

| The user gives you | Route |
|---|---|
| A URL, a website or an API | **Live testing**, below |
| A requirement, user story, ticket, test cases or test plan | **Document review**, below |
| A diff, a pull request or code | **Document review**, below |
| An existing test project or folder | Read [references/existing-suite.md](references/existing-suite.md); for Docker/container work, also read [references/containerized-runners.md](references/containerized-runners.md), then report as in **Document review** |
| A report per module, or one combined report, that should update after each run, load faster or hold a QA verdict | [references/module-reports.md](references/module-reports.md) |
| A question about QA tools or learning | [references/resources.md](references/resources.md) |
| Several of these | Review the documents first. They tell you what the live tests should prove |

Deliver what was asked. If the user wants only a Playwright suite, or only a list of endpoints, do that part and skip the rest.

## Ask which report format

Before you start the work, ask the user once which report they want. Use your tool for asking questions if you have one, put the question in the user's language, and offer these choices:

1. **Standard report** (recommended for one review): one `report.html` with the release decision, findings and evidence.
2. **Module report**: one page per feature, plus one overall report as HTML and PDF. It updates after every test run and has a QA sign-off. Best for a test suite that runs again and again.
3. **My own format**: the user gives a sample, a template or a list of sections, and the report follows it.

Then read [references/report-formats.md](references/report-formats.md) for the choice they made.

- Don't ask when the answer is known: the user named a format or gave a template, the project already has a report format, or they want no report. Say in one line which format you will use.
- The module report needs Cucumber results, so for a document review offer only 1 and 3.
- If nobody can answer, for example in an automated run, use the standard report and say so at the end.
- Ask together with any other question that you have, so that the user is interrupted once.

## Stay inside what the user may test

A URL in a request is permission to look at a site, not to change it. Real orders, messages and accounts affect real people, so:

- By default, only read: open pages, use search, filters and navigation, and send GET requests.
- Submit forms, create data, or send POST, PUT, PATCH or DELETE only when the user says so, or when the target is clearly theirs to change: localhost, a staging host that they named, or a public practice site made for testing. Then pass `--allow-writes` to the scaffold, or set `ALLOW_WRITES=true` in `.env`. That switch guards API calls only, so apply the same rule to clicks in the browser.
- Test only the user's own site and APIs. Discovery lists third-party APIs separately; leave those alone.
- Don't run load tests, guess passwords or send attack payloads unless the user confirms that they are authorised to. Reporting a weakness that you saw in normal use is fine.
- In production, run only scenarios that change nothing. The template enforces this with the `@prodsafe` tag.
- Never write real credentials into features, code or reports. Read them from `.env`.

If the rule keeps you from testing something, list it under "not reviewed" and carry on.

## Live testing

### 1. Create the project

```
npx -y tsx <skill>/scripts/scaffold.mts <new-folder> --url <site> [--api-url <api>] [--allow-writes]
cd <new-folder>
npm install
npm run browsers
```

Everything in it is TypeScript in strict mode, so write your additions in TypeScript too. It is a working project: page objects, an API client that records evidence, hooks, common steps and the report builder. Build on it instead of writing your own. [references/toolkit.md](references/toolkit.md) lists what it contains: saved sign-in with one-time codes, several environments, recording of the page's API calls, Excel and CSV files, screen sizes and npm commands. If the user already has a test project, follow [references/existing-suite.md](references/existing-suite.md) instead of creating a second one.

### 2. Discover

```
npm run discover -- --url <site> --max-pages 15
```

Read `discovery/discovery.md`. It lists pages, forms, broken requests, console errors, accessibility problems and the REST APIs that the pages called, plus API paths that appear in the code but were not called. Look at the screenshots too, because layout and wording problems appear only there. Use `--api-host <host>` when the user's API is on another domain, and `--storage-state <file>` with a saved Playwright login for pages behind sign-in.

Discovery opens pages but doesn't interact with them. Endpoints behind a search, a cart or a login appear only when you use those features, so watch for them while you explore. Once a scenario uses them, the report lists them by itself.

### 3. Explore, then decide what to test

Use the main journeys yourself in a short throwaway Playwright script before you write any scenario. Exploring is where most bugs are found; the suite then proves them and keeps them from coming back.

Read [references/test-design.md](references/test-design.md) for where bugs hide in web pages and APIs. Put effort where failure would hurt users most: money, data loss, access, then the main journey, then the rest.

Check results against an independent source. Work out amounts and counts yourself, and compare the page with the API. "The result is visible" passes on a wrong result.

### 4. Write the scenarios

Read [references/bdd.md](references/bdd.md) before you write features, steps or page objects. In short: scenarios describe behaviour in the language of the business, steps are thin, locators live in page objects, and endpoint details live in API clients.

Write the expected behaviour, not the current behaviour. When the product is wrong the scenario must fail, because that failure is the evidence. Never loosen an assertion to make the suite green.

### 5. Run

```
npm run typecheck
npm run check        # finds undefined or ambiguous steps
npm test
```

Set `WORKERS=4` to run scenarios in parallel, and start long runs in the background. For every failure, decide whether the product or the test is wrong. Reproduce it by hand if you are not sure. Fix wrong tests and run again. Run the suite twice before you report; a result that changes between runs is a flaky test or a race in the product, and you need to know which.

### 6. Report

This is the standard report. For the other two formats, follow [references/report-formats.md](references/report-formats.md) instead.

Write `findings.json` as described in [references/report.md](references/report.md), then:

```
npm run report
```

This writes one file, `reports/report.html`. It opens with the decision for a boss or client, and the other views hold the findings, test evidence, scope and documents for the team. It works offline, can be emailed, and saves as a PDF (summary only, or everything). Git ignores `reports/`, so use `--out` with another folder when the user wants to keep the report in the repository.

Totals are counted from the test results, so don't type any yourself. The builder refuses to run when a failed scenario has no explanation or the decision contradicts the findings. Fix the cause rather than working around it.

## Document review

1. Read [references/document-review.md](references/document-review.md) for the kind of document you have.
2. Review it. Quote the exact words or lines that each finding is about.
3. Show what better looks like: the rewritten criterion, the missing test case, the corrected code. Put new test cases in `testCases` and larger pieces (a rewritten story, corrected code, a `.feature` file) in files listed under `files`, so that the report carries them. Where the answer isn't known, don't invent it: put the question in `openQuestions`.
4. For the standard report, write `findings.json` as described in [references/report.md](references/report.md), then build the report. No project or install is needed:

```
npx -y tsx <skill>/assets/template/tools/build-report.mts --findings findings.json --out reports
```

## What the user receives

Deliver the report in the format that the user chose (`report.html` for the standard one), and the test project when there is one. Don't deliver Markdown files, unless that is the user's own format: people outside the team can't read them comfortably, and a second copy of the report goes out of date. Larger pieces that you write in Markdown go under `files`, and the report shows them formatted under Documents.

Write the summary view for someone who decides and doesn't test. They want to know: can we release, what stops us, what could still go wrong, and who does what next. [references/report.md](references/report.md) says what senior testers put there.

## Work with other skills

When one of these is in your list of available skills, load it at the moment it helps. They are optional: without them, carry on with this skill alone.

| Skill | Load it when |
|---|---|
| `accessibility-engineering` | The user asks for an accessibility review, or discovery finds accessibility problems that need a manual check. Use its audit steps only, because a review doesn't change the product |
| `frontend-design` | The user wants the report restyled, for example in a client's brand. The design lives in `tools/report/style.css` and `page.mts` |
| `dataviz` | You add a chart to the report |

The normal report needs none of them: its design is finished, so don't redesign it on each run.

## Judge findings like a senior tester

- **Evidence or it isn't a finding.** Each one needs something the reader can check: a response, an error, a screenshot, a quoted line. If you suspect something but couldn't confirm it, put it under next steps as a thing to check.
- **One cause, one finding.** The same missing label on ten pages is one finding with ten locations.
- **Severity is about the effect on users**, not how easy it was to find or fix. The scale is in `references/report.md`.
- **Say what you didn't test.** A reader takes silence as "tested and fine".
- **Don't pad.** Five real findings beat twenty that include matters of taste.

## Finish

Open the report in a browser and look at each view, at desktop and phone width. Use `browser.newContext({ reducedMotion: 'reduce' })` for screenshots. Then tell the user the decision, the worst findings in a sentence each, what wasn't tested, and where the report and the test project are.
