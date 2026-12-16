# Report formats

The user chose one of three. Whatever the format, the rules in "Judge findings like a senior tester" and the severity scale in [report.md](report.md) apply, and every number comes from the result files.

## 1. Standard report

Follow [report.md](report.md).

## 2. Module report

One page per feature in `qa-reports/<module>/`, and `qa-reports/all-modules-report.html` and `.pdf` for everyone else. Add it to the test project before the first real run:

```
npx -y tsx <skill>/scripts/add-module-report.mts <project> --product "<name>" --url <site> --environment "<such as Staging>"
```

It copies the code to `tools/module-report`, adds the npm commands, and overwrites no file. In a project made from the template nothing else is needed. In any other project it prints what to add to the Cucumber configuration. Do that by hand, in the team's style.

If the project already has pages in `qa-reports`, commit or copy them first. Link each one with `data-feature="<path of the feature file>"` on `<body>` and `data-scenario="<scenario name>"` on each row of its scenario table. The second and later scenarios with the same name get ` #2`, ` #3` and so on.

| Command | Does |
|---|---|
| `npm test` | Runs the tests, makes a page for each new feature and updates every page and the overall report |
| `npm run report:modules` | Builds the overall report again, for example after you edited a page |
| `npm run report:verdict` | Opens a local form where a person gives the verdict of each module |

The report changes only when `BASE_URL` names the site in `qa-reports/report.json`, and never in CI. In a project that keeps the address in another variable, set `BASE_URL` as well.

### What you write yourself

The pages get their results, charts and a suggested verdict from the run. Add the findings as defects, above the Scenarios card in the module's page, and then run `npm run report:modules`:

```html
<div class="section-card">
  <div class="section-title">Defects</div>
  <div class="defect-card">
    <div class="defect-header"><span class="defect-id">BUG-01</span><span class="badge badge-high">High Severity</span></div>
    <div class="defect-title">A card that has expired is accepted</div>
    <div class="defect-desc">Expected: the card is refused. Actual: the order is placed. Steps: ...</div>
    <div class="defect-evidence"><a href="screenshots/01_expired_card.png">Screenshot</a></div>
  </div>
</div>
```

- Use `badge-critical`, `badge-high`, `badge-medium` or `badge-low`, with the matching words. Remove the card when the defect is fixed.
- Put pictures in the module's `screenshots` folder. The build names each picture that nobody has checked. Look at it, then add it to `screenshots` in `report.json` with its `sha256`, and `cover` areas for private data: `"shop/01_expired_card.png": { "sha256": "...", "cover": [[left, top, right, bottom]] }`.
- The overall report hides emails, IP addresses and long numbers. Add other private data to `hide` in `report.json`, as a pattern and the text to show: `"CUST-\\d+": "[customer hidden]"`.
- What was not tested has no place in the pages, so tell the user.
- Never fill in the verdict form for the user. The suggestion stays until a person signs off.

Check the result as in "Keep the page fast" and "Printing and PDF" in [module-reports.md](module-reports.md).

## 3. The user's own format

1. **Get the format.** Ask for one of these: a finished report as a sample, an empty template (Word, Excel, HTML, PDF or Markdown), or the sections in order. Ask also for the file type to deliver, if the sample doesn't show it.
2. **Read all of it**, then list its sections, columns, status and severity words, ID style, date format, language and branding. If it contains another project's data, use only its structure.
3. **Show a short plan before you fill it in**: each section, and where its content comes from (test results, findings, the user, or nothing yet). Let the user correct it.
4. **Fill it in.**
   - Keep their order, headings and words. Map the severity levels to theirs, and show the mapping if a level has no match.
   - Fill in a copy of a Word or Excel template, so that its styles, formulas and logo stay. Don't rebuild it.
   - Count from `reports/cucumber.json` with a small script, not by hand.
   - Leave a field empty and marked, such as "To be filled in by QA", when only a person knows it. Never invent a name, a date, an approval or a result.
   - If a critical finding or an untested area has no place in their format, tell the user and suggest where it could go. Don't leave it out silently.
5. **Make it repeatable** when the user will need it again: save the template in the project and write one script that fills it from the results, with an npm command.
6. **Check it**: open the finished file, compare it with the sample section by section, and compare the totals with the results file.
