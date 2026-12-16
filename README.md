# qa-review

A skill that makes your AI assistant work like a senior QA engineer. It works in Claude Code, Codex, Gemini CLI and Antigravity.

Give it a website, an API, a user story, test cases or a code change. It finds the problems, proves each one, and writes one HTML report that a manager can decide from and a developer can work from.

## What it does

- **Websites and APIs:** opens the site in a real browser, finds the APIs that it calls, and writes and runs a Playwright and Cucumber test project in TypeScript.
- **Stories, test cases and code changes:** finds contradictions, gaps and bugs, and writes the missing test cases.
- **The report:** opens with a clear decision, then shows what to fix first, release criteria, risks, and proof for every problem. It is one file that works offline, with PDF and CSV export.

Download the files in [examples](examples) and open them in a browser to see real reports.

## Install

You need [Node.js](https://nodejs.org) 20.12 or newer.

```
git clone https://github.com/cosmic-realm/qa-review-skills.git
cd qa-review-skills
node install.mjs
```

This installs the skill for all four tools. Start a new session afterwards.

| Tool | Installed in | How to call it |
|---|---|---|
| Claude Code | `~/.claude/skills/qa-review` | `/qa-review`, or just ask |
| Codex | `~/.agents/skills/qa-review` | `$qa-review`, or just ask |
| Gemini CLI | `~/.agents/skills/qa-review` | Just ask. `/skills list` shows whether it is loaded |
| Antigravity | `~/.agents/skills/qa-review` | Just ask |

| You want to | Run |
|---|---|
| Update | `git pull`, then `node install.mjs` |
| Install for one project, to share with a team | `node install.mjs --project <folder>` |
| Install for Claude Code only | `node install.mjs --only claude` |
| Install for the other three only | `node install.mjs --only agents` |
| Remove it | `node install.mjs --uninstall` |

## Use

- "Test https://staging.example.com and give me a report for my client"
- "Review this user story and its test cases", then paste them
- "Review this pull request like a tester", then paste the diff

The first test of a website takes longer, because it downloads the test tools and a browser.

## Choose your report

The skill asks which report you want before it starts:

| Format | What you get |
|---|---|
| Standard | One `report.html` with the decision, findings and evidence |
| Module report | One page per feature, plus one overall report as HTML and PDF. It updates after every test run, and QA signs off in a small local form |
| Your own | Give it a sample, a template or a list of sections, and it follows that |

## What it may touch

By default the skill only looks and reads. It submits forms or changes data only when you allow it, or when the site is clearly a test copy. Test only sites that you own or have permission to test.

Reports can contain screenshots and API responses, so check them for personal data before you share them.

## Folders

| Folder | Contents |
|---|---|
| `qa-review/` | The skill. `SKILL.md` is the entry point |
| `qa-review/assets/template/` | The test project and the report builder that it starts from |
| `qa-review/assets/module-report/` | The module report, added to a test project when you choose it |
| `qa-review/evals/` | Test cases for the skill itself. They are not installed |
| `examples/` | Example reports |

## Included work by others

The reports use the [Mona Sans](https://github.com/github/mona-sans) font (SIL Open Font License), [marked](https://github.com/markedjs/marked) (MIT) and [Chart.js](https://www.chartjs.org) (MIT). Their licences are in `qa-review/assets/template/tools/report/` and at the top of `qa-review/assets/module-report/page-assets/chart.umd.js`.
