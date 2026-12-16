// Joins every module page in qa-reports into one offline report, as HTML and PDF.
// Run it with: npm run report:modules. A test run starts it too, with --after-run, to put its results in the pages first.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium } from '@playwright/test';
import readModule from './read-module.mjs';
import { KEEP_NAMES, REPORTS, esc, settings, updateModules } from './modules.mjs';
import { browserScript } from './browser-script.mjs';
import type { Counter, ModuleSource, ReportModule, Shot, Totals } from './types.mjs';

const ASSETS = path.join(REPORTS, 'assets');
const OUT = path.join(REPORTS, 'all-modules-report');
const REPORT_SCRIPT = browserScript(path.join(import.meta.dirname, 'browser/report.ts'));
const KNOWN_SHOTS = settings.screenshots;
const FILE_NAME = settings.product.toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-|-$/g, '');

const read = (...parts: string[]) => fs.readFileSync(path.join(...parts), 'utf8');
const warnings: string[] = [];

/** The shared copy can leave the team, so private data is hidden in its text. The module pages keep theirs. */
function hidePrivate(html: string) {
  for (const [pattern, label] of Object.entries(settings.hide)) html = html.replace(new RegExp(pattern, 'g'), () => label);
  return html
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email hidden]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP hidden]')
    .replace(/\+?\b\d{10,}\b/g, '[number hidden]'); // phone numbers and long ids
}

function readShot(slug: string, file: string): Shot {
  const key = `${slug}/${file}`;
  const data = fs.readFileSync(path.join(REPORTS, slug, 'screenshots', file));
  const known = KNOWN_SHOTS[key];
  const changed = known !== undefined && known.sha256 !== crypto.createHash('sha256').update(data).digest('hex');
  if (changed && known.cover.length) {
    throw new Error(
      `${key} has changed, and the old picture showed private data. Check the new one, then update its "sha256" and "cover" areas in qa-reports/report.json.`
    );
  }
  if (!known || changed) warnings.push(`${key} is a new or changed screenshot. Check it for private data before you share the report`);
  const type = /png$/i.test(file) ? 'png' : /webp$/i.test(file) ? 'webp' : 'jpeg';
  return { file, src: `data:image/${type};base64,${data.toString('base64')}`, cover: known?.cover ?? [] };
}

function findModules() {
  const modules: ModuleSource[] = [];
  for (const entry of fs.readdirSync(REPORTS, { withFileTypes: true })) {
    const slug = entry.name;
    if (!entry.isDirectory() || slug === 'assets') continue;
    const page = fs.readdirSync(path.join(REPORTS, slug)).find((f) => f.endsWith('.html'));
    if (!page) {
      warnings.push(`${slug} has no HTML page, so it is not in the report`);
      continue;
    }
    const shotDir = path.join(REPORTS, slug, 'screenshots');
    const shots = fs.existsSync(shotDir) ? fs.readdirSync(shotDir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort() : [];
    modules.push({
      slug,
      name: slug[0].toUpperCase() + slug.slice(1).replace(/-/g, ' '),
      html: hidePrivate(read(REPORTS, slug, page)),
      shots: shots.map((file) => readShot(slug, file)),
    });
  }
  return modules;
}

/** Runs in the browser: paints over private areas, given as [left, top, right, bottom]. */
async function coverShot({ src, cover }: Shot) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  context.fillStyle = '#8aa0b4';
  for (const [left, top, right, bottom] of cover) context.fillRect(left, top, right - left, bottom - top);
  return canvas.toDataURL('image/png');
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

const COUNTERS: Counter[] = ['total', 'passed', 'failed'];

function addUp(modules: ReportModule[]) {
  const totals: Totals = { total: 0, passed: 0, failed: 0, other: {} };
  for (const { results } of modules) {
    for (const key of COUNTERS) totals[key] += results[key];
    for (const [status, n] of Object.entries(results.other)) totals.other[status] = (totals.other[status] ?? 0) + n;
  }
  const defects = modules.flatMap((m) => m.defects.map((d) => ({ ...d, module: m })));
  const summary = [`${totals.failed} failed`, ...Object.entries(totals.other).map(([status, n]) => `${n} ${status}`)].join(', ');
  return { ...totals, defects, summary };
}

function overview(modules: ReportModule[], date: string) {
  const { total, passed, failed, other, defects, summary } = addUp(modules);
  const rate = Math.floor((passed / total) * 1000) / 10; // rounds down, so 100% means every scenario
  const metric = (label: string, value: number, tone: string) =>
    `<div class="metric-card"><div class="metric-title">${esc(label)}</div><div class="metric-value text-${tone}">${value}</div></div>`;
  const card = ({ slug, name, tone, verdict, results: r, defects: d, shots }: ReportModule) => {
    const facts = [`${r.passed} of ${r.total} passed`, d.length && plural(d.length, 'defect'), shots && plural(shots, 'screenshot')];
    return `<a class="module-card" href="#${slug}" data-tone="${esc(tone)}"><strong>${esc(name)}</strong><span class="verdict">${esc(verdict)}</span>
      <span class="bar" aria-hidden="true"><i class="pass" style="flex:${r.passed}"></i><i class="fail" style="flex:${r.failed}"></i><i class="warn" style="flex:${r.total - r.passed - r.failed}"></i></span>
      <span class="small">${facts.filter(Boolean).join(' · ')}</span></a>`;
  };
  const defectRow = (d: (typeof defects)[number]) =>
    `<tr><td><strong>${esc(d.id)}</strong></td><td>${esc(d.title)}</td><td><span class="tag tag-${esc(d.severity.toLowerCase())}">${esc(d.severity)}</span></td><td><a href="#${d.module.slug}">${esc(d.module.name)}</a></td></tr>`;

  return `<section class="overview" id="overview" aria-labelledby="overview-title">
  <div class="container">
    <div class="overview-lead">
      <div>
        <h1 id="overview-title">${passed} of ${total} scenarios passed across ${plural(modules.length, 'module')}</h1>
        <p>${capital(summary)}. ${plural(defects.length, 'defect')} reported in ${plural(new Set(defects.map((d) => d.module)).size, 'module')}. Each module keeps its own QA decision.</p>
        <p class="small">Combined on ${date} from the module reports. Emails, IP addresses and long numbers, such as phone numbers, are hidden in this copy.</p>
      </div>
      <div class="ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/><circle class="arc" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${rate} 100"/></svg><b><span>${rate}%</span><small>pass rate</small></b></div>
    </div>
    <div class="metrics-grid">${[
      metric('Scenarios', total, 'primary'),
      metric('Passed', passed, 'success'),
      metric('Failed', failed, failed ? 'danger' : 'success'),
      ...Object.entries(other).map(([status, n]) => metric(capital(status), n, 'warning')),
      metric('Defects reported', defects.length, defects.length ? 'danger' : 'success'),
    ].join('')}</div>
    <h2>Modules</h2>
    <div class="module-grid">${modules.map(card).join('')}</div>
    ${defects.length ? `<div class="overview-defects"><h2>Defects reported</h2><div class="section-card"><table><thead><tr><th>ID</th><th>Defect</th><th>Severity</th><th>Module</th></tr></thead><tbody>${defects.map(defectRow).join('')}</tbody></table></div></div>` : ''}
  </div>
</section>`;
}

const ICONS = {
  share: '<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/>',
  page: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4M13.5 6l-3 12"/>',
  save: '<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 16v4h14v-4"/>',
};
const button = (action: string, icon: keyof typeof ICONS, label: string, hint: string) =>
  `<button type="button" class="btn" data-action="${action}" title="${hint}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>${label}</button>`;

function assemble(modules: ReportModule[], pdf: string, now: Date) {
  const date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const font = fs.readFileSync(path.join(ASSETS, 'mona-sans.woff2')).toString('base64');
  const css = read(ASSETS, 'report.css').replace('url("mona-sans.woff2")', `url("data:font/woff2;base64,${font}")`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(settings.product)} QA report, all modules</title>
<style>${css}
${read(import.meta.dirname, 'common.css')}</style>
<script>${read(ASSETS, 'chart.umd.js')}</script>
<script>${REPORT_SCRIPT}</script>
</head>
<body data-file="${FILE_NAME}-qa-report-${day}">
<header>
  <div class="brand"><div class="brand-logo">QA</div><div><div class="brand-title">${esc(settings.product)} QA report</div><div class="brand-subtitle">All modules in one report</div></div></div>
  <div class="header-tools share-tools">${button('share-pdf', 'share', 'Share PDF', 'Share this report as a PDF file')}${button('share-html', 'page', 'Share HTML', 'Share this report as a web page file')}${button('save-pdf', 'save', 'Save PDF', 'Save this report as a PDF file')}</div>
  <nav class="jump" aria-label="Modules"><a href="#overview">Overview</a>${modules.map((m) => `<a href="#${m.slug}">${esc(m.name)}</a>`).join('')}</nav>
</header>
<div class="notice" role="status"></div>
<main>
${overview(modules, date)}
${modules.map((m) => m.html).join('\n')}
</main>
<script type="text/plain" id="report-pdf">${pdf}</script>
<script>window.moduleCharts = {
${modules.map((m) => `${JSON.stringify(m.slug)}: () => {${m.charts}}`).join(',\n')}
};</script>
<script>${browserScript(path.join(import.meta.dirname, 'browser/client.ts'))}</script>
</body>
</html>
`;
}

const PDF_FOOTER = `<div style="width:100%;padding:0 12mm;font:8px Segoe UI,sans-serif;color:#4f6a83;display:flex;justify-content:space-between">
  <span>${esc(settings.product)} QA report</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;

async function main() {
  fs.writeFileSync(path.join(ASSETS, 'report.js'), `// Made from tools/module-report/browser/report.ts by npm run report:modules. Change that file, not this one.\n${REPORT_SCRIPT}`);
  const now = new Date();
  const browser = await chromium.launch();
  try {
    const useRun = process.argv.includes('--after-run');
    const { updated } = await updateModules(browser, { useRun });
    if (useRun && !updated) {
      console.log('Overall report: this run tested no scenario, so the report keeps its last results.');
      return;
    }
    const sources = findModules();
    if (!sources.length) throw new Error('No module pages were found in qa-reports.');
    const page = await browser.newPage({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    await page.evaluate(KEEP_NAMES);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const modules: ReportModule[] = [];
    for (const source of sources) {
      for (const shot of source.shots) if (shot.cover.length) shot.src = await page.evaluate(coverShot, shot);
      modules.push(await page.evaluate(readModule, source));
    }
    for (const { name, typed, results } of modules) {
      for (const key of COUNTERS) {
        if (Number.isFinite(typed[key]) && typed[key] !== results[key]) {
          warnings.push(`${name}: its number card says ${typed[key]} ${key}, but its scenario table has ${results[key]}`);
        }
      }
    }

    // The PDF is made first and travels inside the HTML, so sharing it takes one click
    await page.setContent(assemble(modules, '', now), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      outline: true,
      tagged: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: PDF_FOOTER,
    });
    if (errors.length) throw new Error(`The page has a script error: ${errors[0]}`);

    fs.writeFileSync(`${OUT}.pdf`, pdf);
    fs.writeFileSync(`${OUT}.html`, assemble(modules, pdf.toString('base64'), now));
    const { total, passed, summary, defects } = addUp(modules);
    console.log(`${modules.length} modules, ${total} scenarios: ${passed} passed, ${summary}. ${plural(defects.length, 'defect')}.`);
    for (const warning of warnings) console.warn(`Check: ${warning}.`);
    for (const type of ['html', 'pdf']) console.log(`Created ${path.relative(process.cwd(), `${OUT}.${type}`)}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`The common report was not created. ${error.message}`);
  process.exitCode = 1;
});
