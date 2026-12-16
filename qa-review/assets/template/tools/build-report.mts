// Builds report.html: one file that holds the decision, findings, evidence and plan, and works offline.
// It reads findings.json, plus the test results and the discovery data when they exist. Nothing to install.
//
//   npx -y tsx tools/build-report.mts [--findings findings.json] [--results reports/cucumber.json]
//                               [--discovery discovery/discovery.json] [--out reports]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { load } from './report/data.mjs';
import { plural } from './report/html.mjs';
import { page } from './report/page.mjs';

const { values: args } = parseArgs({
  options: {
    findings: { type: 'string', default: 'findings.json' },
    results: { type: 'string', default: 'reports/cucumber.json' },
    discovery: { type: 'string', default: 'discovery/discovery.json' },
    out: { type: 'string', default: 'reports' },
  },
});

const report = load(args);
const file = join(args.out, 'report.html');
mkdirSync(args.out, { recursive: true });
writeFileSync(file, page(report));

const { passed, failed, notRun } = report.totals;
const tests = report.scenarios.length ? `, ${report.scenarios.length} scenarios (${passed} passed, ${failed} failed, ${notRun} not run)` : '';
console.log(`Wrote ${file}: ${plural(report.findings.length, 'finding')}${tests}.`);
