// Keeps the module pages in qa-reports up to date with test runs and with the verdicts in verdicts.json.
import fs from 'node:fs';
import path from 'node:path';
import type { Browser } from '@playwright/test';
import updatePage from './update-page.mjs';
import type { ModuleState, PageResult, PlannedScenario, RunResults, RunScenario, Status, Verdict } from './types.mjs';

interface ModulePage {
  slug: string;
  name: string;
  page: string;
  file: string;
  html: string;
  /** The feature file that this page shows the results of. */
  feature?: string;
}

const ROOT = path.resolve(import.meta.dirname, '../..');
const REPORTS = path.join(ROOT, 'qa-reports');
const VERDICTS = path.join(REPORTS, 'verdicts.json');
const RUN = path.join(ROOT, 'reports', 'run-results.json');

/** qa-reports/report.json */
interface Settings {
  product: string;
  /** Shown in the pages, such as "Staging". */
  environment: string;
  /** Only runs against this host go into the report. */
  site: string;
  features: string;
  /** Extra private data to hide in the overall report: a pattern, and the text to show instead. */
  hide: Record<string, string>;
  /** Screenshots that a person checked: "module/file.png", its sha256, and areas to paint over as [left, top, right, bottom]. */
  screenshots: Record<string, { sha256: string; cover: number[][] } | undefined>;
}
const settings: Settings = JSON.parse(fs.readFileSync(path.join(REPORTS, 'report.json'), 'utf8'));

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ENTITIES[c]);
const titleOf = (slug: string) => slug[0].toUpperCase() + slug.slice(1).replace(/-/g, ' ');

/** tsx wraps named functions in a helper that does not exist inside the browser. Run this first, so page.evaluate works. */
const KEEP_NAMES = 'globalThis.__name ??= (fn) => fn';

const readVerdicts = (): Record<string, Verdict> => (fs.existsSync(VERDICTS) ? JSON.parse(fs.readFileSync(VERDICTS, 'utf8')) : {});
/** Written in two steps, so a crash can't leave half a file. */
function writeFile(file: string, content: string) {
  fs.writeFileSync(`${file}.part`, content);
  fs.renameSync(`${file}.part`, file);
}
const writeVerdicts = (verdicts: Record<string, Verdict>) => writeFile(VERDICTS, `${JSON.stringify(verdicts, null, 2)}\n`);

function listModules(): ModulePage[] {
  return fs
    .readdirSync(REPORTS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'assets')
    .flatMap(({ name: slug }) => {
      const page = fs.readdirSync(path.join(REPORTS, slug)).find((f) => f.endsWith('.html'));
      if (!page) return [];
      const file = path.join(REPORTS, slug, page);
      const html = fs.readFileSync(file, 'utf8');
      return [{ slug, name: titleOf(slug), page, file, html, feature: html.match(/<body[^>]* data-feature="([^"]+)"/)?.[1] }];
    });
}

/** The scenarios that the feature files have now. Outlines can repeat a name, so the key also counts. */
async function readPlan() {
  const { loadSources } = await import('@cucumber/cucumber/api');
  const { plan, errors } = await loadSources(
    { defaultDialect: 'en', paths: [settings.features], names: [], tagExpression: '', order: 'defined' },
    { cwd: ROOT }
  );
  if (errors.length) throw new Error(`${errors[0].uri}: ${errors[0].message}`);
  const features = new Map<string, PlannedScenario[]>();
  for (const { name, uri, location } of plan) {
    const feature = uri.replace(/\\/g, '/');
    const list = features.get(feature) ?? [];
    features.set(feature, list);
    const nth = list.filter((s) => s.name === name).length + 1;
    list.push({ name, line: location.line, key: nth > 1 ? `${name} #${nth}` : name });
  }
  return features;
}

const CATEGORIES: [RegExp, string][] = [
  [/^@smoke/, 'Smoke'], [/^@api/, 'API'], [/^@(performance|speed)/, 'Performance'], [/^@(responsive|mobile)/, 'Responsive'],
  [/^@(negative|validation)/, 'Validation'], [/^@(a11y|accessibility)/, 'Accessibility'], [/^@positive/, 'Positive'],
];
const categoryOf = (tags: string[]) => CATEGORIES.find(([pattern]) => tags.some((t) => pattern.test(t)))?.[1] ?? 'Functional';

const STATUS: Record<string, Status> = { PASSED: 'PASS', FAILED: 'FAIL' };
function toResults(scenarios: RunScenario[], plan?: PlannedScenario[]): PageResult[] {
  return scenarios.flatMap((s) => {
    if (s.status === 'SKIPPED') return []; // nothing was tested, so the last real result stays
    const planned = plan?.find((p) => p.line === s.line);
    if (!planned) return []; // the feature file changed since the run
    return [{
      key: planned.key,
      name: s.name,
      category: categoryOf(s.tags),
      status: STATUS[s.status] ?? 'BLOCKED',
      error: s.error,
      ms: s.ms,
      passedSteps: s.steps.filter((x) => x === 'PASSED').length,
      totalSteps: s.steps.length,
    }];
  });
}

/** A first page for a feature that has none. Its results are filled in like those of any other page. */
function createPage(feature: string, featureName: string, taken: string[]): ModulePage {
  const base = path.basename(feature, '.feature');
  const toSlug = (name: string) => name.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z\d]+/g, '-');
  // web/login.feature and api/login.feature need two folders
  const slug = taken.includes(toSlug(base)) ? toSlug(`${path.basename(path.dirname(feature))}-${base}`) : toSlug(base);
  const logo = featureName.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  const item = (label: string, value: string) => `      <div class="env-meta-item"><span class="env-meta-label">${label}</span><span class="env-meta-value">${esc(value)}</span></div>`;
  const metric = (label: string) => `      <div class="metric-card"><div class="metric-title">${label}</div><div class="metric-value">–</div></div>`;
  const chart = (id: string) => `      <div class="chart-card"><div class="chart-title"></div><div style="height: 240px;"><canvas id="${id}"></canvas></div></div>`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(featureName)} QA Report | ${esc(settings.product)}</title>
  <script src="../assets/chart.umd.js"></script>
  <script src="../assets/modules.js"></script>
  <script src="../assets/report.js"></script>
  <link rel="stylesheet" href="../assets/report.css">
</head>
<body data-module="${slug}" data-feature="${esc(feature)}" data-tone="warn" data-signoff="warn" data-defects="fail">
  <header>
    <div class="brand"><div class="brand-logo">${esc(logo)}</div><div><div class="brand-title">${esc(featureName)} QA Report</div><div class="brand-subtitle">Automated BDD Feature: ${esc(feature)}</div></div></div>
    <div class="header-badges"><span class="badge badge-uat">${esc(settings.environment)}</span><span class="badge badge-signoff"></span></div>
  </header>
  <div class="container">
    <div class="env-meta-card">
${item('Product Name', settings.product)}
${item('Environment', `${settings.environment} (${settings.site})`)}
    </div>
    <div class="recommendation-box" data-suggested><div class="recommendation-heading"></div><div class="recommendation-text"></div></div>
    <div class="metrics-grid">
${['Total Scenarios', 'Passed', 'Failed', 'Scenario Pass Rate', 'Step Pass Rate', 'Execution Duration'].map(metric).join('\n')}
    </div>
    <div class="charts-grid">
${chart('statusChart')}
${chart('categoryChart')}
    </div>
    <div class="section-card">
      <div class="section-title">Scenarios</div>
      <table data-scenarios><thead><tr><th>ID</th><th>Category</th><th>Scenario Description</th><th>Status</th><th>Notes</th></tr></thead><tbody></tbody></table>
    </div>
  </div>
</body>
</html>
`;
  return { slug, name: titleOf(slug), page: `${base}.html`, file: path.join(REPORTS, slug, `${base}.html`), html, feature };
}

/** Brings every module page up to date. Returns the state of each one, which the verdict page shows. */
async function updateModules(browser: Browser, { useRun = false } = {}): Promise<{ states: ModuleState[]; updated: number }> {
  const verdicts = readVerdicts();
  const modules = listModules();
  const features = new Map<string, PageResult[]>();
  let date = '';
  let plan = new Map<string, PlannedScenario[]>();
  if (useRun) {
    const run: RunResults = JSON.parse(fs.readFileSync(RUN, 'utf8'));
    date = new Date(run.finished).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    plan = await readPlan();
    for (const uri of new Set(run.scenarios.map((s) => s.uri))) {
      const scenarios = run.scenarios.filter((s) => s.uri === uri);
      const results = toResults(scenarios, plan.get(uri));
      features.set(uri, results);
      if (!results.length || modules.some((m) => m.feature === uri)) continue;
      // A page that names no feature may be the one for this feature, and a page by hand must never be replaced
      const unlinked = modules.filter((m) => !m.feature).map((m) => m.page);
      const created = createPage(uri, scenarios[0].feature, modules.map((m) => m.slug));
      if (unlinked.length || fs.existsSync(path.dirname(created.file))) {
        const where = unlinked.join(', ') || path.relative(ROOT, path.dirname(created.file));
        console.warn(`Check: ${uri} has no page. Add data-feature="${uri}" to the <body> of its page, if it is one of these: ${where}.`);
      } else {
        modules.push(created);
      }
    }
  }

  const page = await browser.newPage();
  await page.evaluate(KEEP_NAMES);
  const states: ModuleState[] = [];
  let updated = 0;
  let saveVerdicts = false;
  const writes: [file: string, html: string][] = [];
  for (const m of modules) {
    const results = features.get(m.feature ?? '');
    const run = results?.length ? results : undefined;
    const saved = verdicts[m.slug];
    let out;
    try {
      out = await page.evaluate(updatePage, { html: m.html, run, plan: run && plan.get(m.feature ?? '')?.map((s) => s.key), saved, date });
    } catch (error) {
      throw new Error(`${path.relative(ROOT, m.file)} could not be updated: ${(error as Error).message}`, { cause: error });
    }
    states.push({ slug: m.slug, name: m.name, saved, ...out.state });
    if (!run && !saved) continue; // nothing new for this page
    if (out.original) {
      verdicts[m.slug] = out.original;
      saveVerdicts = true;
    }
    if (run) updated++;
    if (out.html !== m.html) writes.push([m.file, out.html]);
  }
  await page.close();
  if (saveVerdicts) writeVerdicts(verdicts); // first, because it keeps the verdicts that the pages are about to lose
  for (const [file, html] of writes) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeFile(file, html);
  }

  // The "Modules" menu of every page
  const menu = [['All modules in one report', 'all-modules-report.html'], ...modules.map((m): [string, string] => [m.name, `${m.slug}/${m.page}`]).sort(([a], [b]) => a.localeCompare(b))];
  writeFile(path.join(REPORTS, 'assets', 'modules.js'), `// Written by tools/module-report/modules.mts\nwindow.reportModules = ${JSON.stringify(menu, null, 2)};\n`);
  return { states, updated };
}

export { ROOT, REPORTS, KEEP_NAMES, settings, esc, readVerdicts, writeVerdicts, updateModules };
