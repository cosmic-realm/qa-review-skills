# A combined report that updates after every run

Read this when a project has a report page per module, or one report for all modules, and the user wants it to update by itself, load faster, or carry a QA verdict.

The skill has a finished module report. To add it to a project, follow "Module report" in [report-formats.md](report-formats.md). The rules below explain how it works, and apply when a project already has module pages of its own.

## Split what is automatic from what is judged

| Part | Who fills it in |
|---|---|
| Scenario status, counts, pass rate, charts, time of the last run | The test run |
| Suggested verdict | Fixed rules, for example "Do not release" when something failed while a high defect is open |
| Verdict, reason, name | A person |
| Defect details, impact | A person, because a failed step doesn't explain itself |

Use rules for the suggestion, not a language model: the same results must always give the same answer. Label it as a suggestion until someone signs off.

## Put results into the pages safely

- **Link each row to its scenario by a key**, such as `data-scenario="<name>"`, plus a number when an outline repeats a name. Never match by position: hand-written tables are often in another order than the feature file, and the results then land on the wrong rows without any error. List both orders side by side before you link them.
- **Take the list of scenarios from the feature files** (`loadSources` in `@cucumber/cucumber/api`), so that renamed and removed scenarios leave the page.
- **A skipped scenario was not tested.** Keep its last real result. A login that fails can skip the whole suite, and must not wipe the report.
- **A partial run updates only what it ran.** A smoke run must not hide a failure from yesterday's full run. Show when each module last ran, and how many of its scenarios did.
- **Keep environments apart.** Don't mix production results into a UAT report.
- **Never replace a page that someone wrote.** Create a page only when no page can belong to that feature, and otherwise warn and stop. Check for git history or a backup before the first automatic write.
- **A report problem must not fail the tests.** Catch it, say so, and leave the exit code alone.
- Escape error messages, and remove personal data from them, before they go into a page.

Start the update at the end of the run, in a custom formatter's `finished()`, after its own file is closed.

## Verdicts

A page opened from disk can't save to a file. Serve a small local form instead, bound to `127.0.0.1`, that checks the `Host` and `Origin` headers and writes a JSON file. Save with each verdict the results that it was given for. When they change, show the suggestion and "waiting for sign-off", and keep the old verdict as history. Refuse to save when the results changed after the form was opened.

## Keep the page fast

Measure before you change anything: load time with the CPU slowed down four times, then again with one part removed at a time. File size is often not the main cause.

- Draw charts when they scroll into view, not all at once.
- Leave an embedded PDF and the share buttons out of the copy that people send on.

## Printing and PDF

Charts that are drawn on scroll must also be drawn before printing (`beforeprint`). Two things can then blank a whole PDF page in some viewers: `clearRect` on a canvas during printing, and a redraw that was queued earlier (for example on `document.fonts.ready`). Fill with white instead of clearing, and queue no redraw while printing. Test with `reducedMotion: 'reduce'` too, because charts without animation draw at a different moment.

**Render every page of the PDF to a picture and look at it, or compare it with the previous version.** The number of pages, the text and the chart count can all be right while the pages are blank.

## TypeScript

Cucumber 11 finds only `cucumber.js`, `.cjs`, `.mjs`, `.json` or `.yaml`, so keep a small `cucumber.js` that loads the TypeScript settings. It loads custom formatters with `import()`, which refuses `.ts` on Node 20 unless a loader hook allows it. Browsers need JavaScript, so generate it from the TypeScript source and mark it as generated.

## Test it without touching the product

Run the real Cucumber in a copy of the project, with one step definition that matches everything (`/^.*$/`) and fails for chosen scenario names. Check these runs: all pass, one fails, smoke only after a failure, everything skipped, production, and a page that isn't linked yet. Compare the pages before and after each one.
