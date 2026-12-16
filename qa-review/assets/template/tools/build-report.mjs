#!/usr/bin/env node
// Builds report.md and a self-contained, animated report.html from findings.json, plus the test results and the
// discovery data when they exist. Every total is counted from those files, never typed by hand. No dependencies.
//
//   node tools/build-report.mjs [--findings findings.json] [--results reports/cucumber.json]
//                               [--discovery discovery/discovery.json] [--out reports]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    findings: { type: 'string', default: 'findings.json' },
    results: { type: 'string', default: 'reports/cucumber.json' },
    discovery: { type: 'string', default: 'discovery/discovery.json' },
    out: { type: 'string', default: 'reports' },
  },
});

const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];
const VERDICTS = { pass: 'Pass', 'pass-with-issues': 'Pass with issues', fail: 'Fail', blocked: 'Blocked' };
const COVERAGE = ['covered', 'partial', 'not-covered'];

function readJson(path) {
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, 'utf8').replace(/^﻿/, '');
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch (error) {
    console.error(`${path} is not valid JSON: ${error.message}`);
    process.exit(1);
  }
}

const review = readJson(args.findings);
if (!review) {
  console.error(`${args.findings} not found. It holds the title, verdict and findings; see references/report.md in the qa-review skill.`);
  process.exit(1);
}
const scenarios = readScenarios(readJson(args.results) ?? []);
const discovery = readJson(args.discovery);
const findings = [...(review.findings ?? [])].sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
const coverage = review.coverage ?? [];

const count = (list, test) => list.filter(test).length;
const totals = {
  run: scenarios.length,
  passed: count(scenarios, (s) => s.status === 'passed'),
  failed: count(scenarios, (s) => s.status === 'failed'),
  notRun: count(scenarios, (s) => s.status === 'not run'),
  durationMs: scenarios.reduce((sum, s) => sum + s.durationMs, 0),
  severity: Object.fromEntries(SEVERITIES.map((s) => [s, count(findings, (f) => f.severity === s)])),
};
validate();

function readScenarios(features) {
  return features.flatMap((feature) =>
    feature.elements
      .filter((e) => e.type !== 'background')
      .map((e) => {
        const statuses = e.steps.map((s) => s.result.status);
        const attachments = e.steps.flatMap((s) => s.embeddings ?? []).map((a) => ({
          type: a.mime_type,
          data: a.mime_type.startsWith('image/') ? a.data : Buffer.from(a.data, 'base64').toString('utf8'),
        }));
        return {
          feature: feature.name,
          name: e.name,
          tags: (e.tags ?? []).map((t) => t.name),
          status: statuses.includes('failed') ? 'failed' : statuses.every((s) => s === 'passed') ? 'passed' : 'not run',
          durationMs: e.steps.reduce((sum, s) => sum + (s.result.duration ?? 0), 0) / 1e6,
          steps: e.steps
            .filter((s) => !s.hidden || s.result.status === 'failed')
            .map((s) => ({ text: `${s.keyword ?? ''}${s.name ?? ''}`.trim(), status: s.result.status })),
          error: clean(e.steps.find((s) => s.result.error_message)?.result.error_message ?? ''),
          attachments,
        };
      }),
  );
}

/** Drops terminal colours and stack frames inside node_modules. */
function clean(text) {
  return text
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .filter((line) => !/node_modules|node:internal/.test(line))
    .join('\n')
    .trim();
}

function validate() {
  const problems = [];
  const need = (ok, message) => ok || problems.push(message);
  need(review.title, 'title is missing');
  need(review.target, 'target is missing (the URL or the name of what was reviewed)');
  need(review.summary, 'summary is missing');
  need(VERDICTS[review.verdict?.status], `verdict.status must be one of: ${Object.keys(VERDICTS).join(', ')}`);
  need(review.verdict?.reason, 'verdict.reason is missing');
  const ids = new Set();
  findings.forEach((f, i) => {
    const name = f.id ?? `findings[${i}]`;
    need(f.id && !ids.has(f.id), `${name}: id is missing or used twice`);
    ids.add(f.id);
    need(SEVERITIES.includes(f.severity), `${name}: severity must be one of: ${SEVERITIES.join(', ')}`);
    for (const key of ['title', 'location', 'actual', 'expected', 'evidence', 'recommendation']) need(f[key], `${name}: ${key} is missing`);
    if (f.scenario) need(scenarios.some((s) => s.name === f.scenario), `${name}: no scenario in the results is called "${f.scenario}"`);
    if (f.screenshot) need(existsSync(shotPath(f.screenshot)), `${name}: screenshot ${f.screenshot} does not exist`);
  });
  coverage.forEach((c, i) => {
    need(c.item && COVERAGE.includes(c.status), `coverage[${i}]: needs an item, and a status that is one of: ${COVERAGE.join(', ')}`);
  });
  const serious = totals.severity.critical + totals.severity.high;
  need(
    review.verdict?.status !== 'pass' || (!serious && !totals.failed),
    `verdict is "pass", but there are ${serious} critical or high findings and ${totals.failed} failed scenarios`,
  );
  // A failure that no finding explains is either an unreported bug or a broken test. Both need a decision.
  for (const s of scenarios.filter((x) => x.status === 'failed')) {
    need(
      findings.some((f) => f.scenario === s.name) || (review.testIssues ?? []).some((t) => t.scenario === s.name),
      `failed scenario "${s.name}" is not explained: set "scenario" on its finding, or list it in testIssues`,
    );
  }
  if (problems.length) {
    console.error(`The report was not built. Fix these in ${args.findings}:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
}

function shotPath(path) {
  return resolve(dirname(args.findings), path);
}

const seconds = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const date = review.date ?? new Date().toISOString().slice(0, 10);
const firstPartyApis = (discovery?.apis ?? []).filter((a) => a.firstParty);
const label = (s) => s.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const verdictLabel = review.verdict.label ?? VERDICTS[review.verdict.status];

// ---------------------------------------------------------------- Markdown

function markdown() {
  const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>');
  const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)];
  const bullets = (list) => list.map((x) => `- ${x}`);
  const fence = (text) => {
    const ticks = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
    return [`${ticks}text`, text, ticks];
  };
  const out = [`# ${review.title}`, '', `**Verdict: ${verdictLabel}.** ${review.verdict.reason}`, '', review.summary, ''];

  out.push(...table(['Detail', 'Value'], [
    ['Target', review.target],
    ['Date', date],
    ...Object.entries(review.environment ?? {}),
    ['Findings', `${findings.length} (${SEVERITIES.map((s) => `${totals.severity[s]} ${s}`).join(', ')})`],
    ...(totals.run ? [['Scenarios', `${totals.run} total: ${totals.passed} passed, ${totals.failed} failed, ${totals.notRun} not run, in ${seconds(totals.durationMs)}`]] : []),
  ]), '');

  if (review.scope) {
    out.push('## Scope', '');
    if (review.scope.reviewed?.length) out.push('**Reviewed**', '', ...bullets(review.scope.reviewed), '');
    if (review.scope.notReviewed?.length) out.push('**Not reviewed**', '', ...bullets(review.scope.notReviewed), '');
  }

  out.push('## Findings', '');
  if (!findings.length) out.push('No problems found in the reviewed scope.', '');
  else out.push(...table(['ID', 'Severity', 'Finding', 'Location'], findings.map((f) => [f.id, label(f.severity), f.title, f.location])), '');
  for (const f of findings) {
    out.push(`### ${f.id}: ${f.title}`, '', `**Severity:** ${label(f.severity)}${f.area ? ` | **Area:** ${f.area}` : ''} | **Location:** ${f.location}`, '');
    if (f.impact) out.push(`**Impact:** ${f.impact}`, '');
    if (f.steps?.length) out.push('**Steps to reproduce**', '', ...f.steps.map((s, i) => `${i + 1}. ${s}`), '');
    out.push(`**Expected:** ${f.expected}`, '', `**Actual:** ${f.actual}`, '', '**Evidence**', '', ...fence(String(f.evidence)), '');
    if (f.screenshot) out.push(`Screenshot: ${f.screenshot}`, '');
    if (f.scenario) out.push(`Failing scenario: ${f.scenario}`, '');
    out.push(`**Recommendation:** ${f.recommendation}`, '');
  }

  if (coverage.length) out.push('## Coverage', '', ...table(['Item', 'Status', 'Covered by', 'Gap'], coverage.map((c) => [c.item, label(c.status), (c.by ?? []).join(', '), c.gap])), '');
  if (scenarios.length) {
    out.push('## Test results', '', ...table(['Feature', 'Scenario', 'Tags', 'Result', 'Time'], scenarios.map((s) => [s.feature, s.name, s.tags.join(' '), label(s.status), seconds(s.durationMs)])), '');
    const failed = scenarios.filter((s) => s.error);
    if (failed.length) out.push('### Failure details', '', ...failed.flatMap((s) => [`**${s.name}**`, '', ...fence(s.error), '']));
  }
  if (review.testIssues?.length) out.push('## Problems in the tests themselves', '', ...review.testIssues.map((t) => `- **${t.scenario}**: ${t.reason}`), '');
  if (firstPartyApis.length) out.push('## APIs found', '', ...table(['Method', 'Endpoint', 'Status', 'Slowest', 'Seen on'], firstPartyApis.map((a) => [a.method, a.url, a.statuses.join(', '), seconds(a.slowestMs), a.seenOn.join(', ')])), '');
  if (review.nextSteps?.length) out.push('## Next steps', '', ...review.nextSteps.map((s, i) => `${i + 1}. ${s}`), '');
  return out.join('\n');
}

// ---------------------------------------------------------------- HTML

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function screenshotSrc(path) {
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(path).toLowerCase()];
  return mime ? `data:${mime};base64,${readFileSync(shotPath(path)).toString('base64')}` : undefined;
}

const ICONS = {
  critical: '<path d="M8 1l7 7-7 7-7-7z"/>',
  high: '<path d="M8 2l7 12H1z"/>',
  medium: '<rect x="2" y="2" width="12" height="12" rx="2"/>',
  low: '<circle cx="8" cy="8" r="6"/>',
  info: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  passed: '<path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  failed: '<path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  'not run': '<path d="M3 8h10" fill="none" stroke="currentColor" stroke-width="2.5"/>',
};
const ALIAS = { covered: 'passed', partial: 'medium', 'not-covered': 'failed', skipped: 'not run', undefined: 'not run', pending: 'not run', ambiguous: 'not run' };
function badge(kind) {
  const key = ALIAS[kind] ?? kind;
  return `<span class="badge"><svg class="i-${key.replace(' ', '-')}" viewBox="0 0 16 16" aria-hidden="true">${ICONS[key] ?? ICONS.info}</svg>${esc(label(kind))}</span>`;
}
const section = (id, title, body) => `<section id="${id}" class="reveal"><h2>${title}</h2>${body}</section>`;
const htmlTable = (head, rows) =>
  `<div class="scroll" tabindex="0"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const htmlList = (items, tag = 'ul') => `<${tag}>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</${tag}>`;

function resultsBar() {
  const parts = [['passed', totals.passed], ['failed', totals.failed], ['not run', totals.notRun]].filter(([, n]) => n);
  const share = (n) => Math.round((n / totals.run) * 100);
  return `<figure class="card"><figcaption>Scenario results</figcaption>
<div class="stack" role="img" aria-label="${parts.map(([k, n]) => `${n} ${k}`).join(', ')}">${parts
    .map(([k, n]) => `<span class="seg s-${k.replace(' ', '-')}" style="flex-grow:${n}" title="${label(k)}: ${n} of ${totals.run} (${share(n)}%)">${share(n) >= 12 ? `${share(n)}%` : ''}</span>`)
    .join('')}</div>
<div class="legend">${parts.map(([k, n]) => `<span>${badge(k)} ${n}</span>`).join('')}</div></figure>`;
}

function severityBars() {
  const max = Math.max(1, ...Object.values(totals.severity));
  return `<figure class="card"><figcaption>Findings by severity</figcaption><div class="bars">${SEVERITIES.map((s) => {
    const n = totals.severity[s];
    return `<div class="row" title="${label(s)}: ${n}">${badge(s)}<span class="track">${n ? `<span class="bar b-${s}" style="width:${(n / max) * 88}%"></span>` : ''}<b>${n}</b></span></div>`;
  }).join('')}</div></figure>`;
}

function findingCard(f) {
  const src = f.screenshot && screenshotSrc(f.screenshot);
  const facts = [['Location', f.location], ['Area', f.area], ['Impact', f.impact], ['Expected', f.expected], ['Actual', f.actual]].filter(([, v]) => v);
  return `<details class="finding item" data-kind="${f.severity}" ${['critical', 'high'].includes(f.severity) ? 'open' : ''}>
<summary>${badge(f.severity)}<span class="name"><span class="id">${esc(f.id)}</span> ${esc(f.title)}</span></summary>
<div class="body"><dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
${f.steps?.length ? `<h3>Steps to reproduce</h3>${htmlList(f.steps, 'ol')}` : ''}
<h3>Evidence</h3><pre tabindex="0">${esc(f.evidence)}</pre>
${src ? `<img loading="lazy" src="${src}" alt="Screenshot for ${esc(f.id)}: ${esc(f.title)}">` : ''}
<h3>Recommendation</h3><p>${esc(f.recommendation)}</p>
${f.scenario ? `<p class="muted">Failing scenario: ${esc(f.scenario)}</p>` : ''}</div></details>`;
}

function scenarioCard(s) {
  const files = s.attachments
    .map((a) => (/^image\/(png|jpeg|webp)$/.test(a.type) ? `<img loading="lazy" src="data:${a.type};base64,${a.data}" alt="Page when the scenario &quot;${esc(s.name)}&quot; failed">` : `<pre tabindex="0">${esc(a.data)}</pre>`))
    .join('');
  return `<details class="item" data-kind="${s.status}"><summary>${badge(s.status)}<span class="name">${esc(s.name)}<span class="muted"> ${esc(s.feature)}</span></span><span class="muted">${seconds(s.durationMs)}</span></summary>
<div class="body"><ul class="steps">${s.steps.map((x) => `<li>${badge(x.status)} ${esc(x.text)}</li>`).join('')}</ul>
${s.error ? `<h3>Error</h3><pre tabindex="0">${esc(s.error)}</pre>` : ''}${files ? `<h3>Evidence</h3>${files}` : ''}</div></details>`;
}

const filters = (target, kinds) =>
  `<div class="filters" data-target="${target}" role="group" aria-label="Filter"><button type="button" aria-pressed="true" data-filter="all">All</button>${kinds.map(([k, n]) => `<button type="button" aria-pressed="false" data-filter="${k}">${label(k)} (${n})</button>`).join('')}</div>`;

function html() {
  const kinds = SEVERITIES.filter((s) => totals.severity[s]).map((s) => [s, totals.severity[s]]);
  const results = [['passed', totals.passed], ['failed', totals.failed], ['not run', totals.notRun]].filter(([, n]) => n);
  const covered = count(coverage, (c) => c.status === 'covered');
  const tiles = [
    ['Findings', findings.length],
    ['Critical and high', totals.severity.critical + totals.severity.high],
    ...(totals.run ? [['Scenarios run', totals.run - totals.notRun], ['Scenarios passed', totals.passed]] : []),
    ...(coverage.length ? [[`Items fully covered, of ${coverage.length}`, covered]] : []),
    ...(firstPartyApis.length ? [['API endpoints found', firstPartyApis.length]] : []),
  ];
  const sections = [
    ['findings', 'Findings', findings.length ? `${kinds.length > 1 ? filters('findings', kinds) : ''}${findings.map(findingCard).join('')}` : '<p>No problems found in the reviewed scope.</p>'],
    coverage.length && ['coverage', 'Coverage', htmlTable(['Item', 'Status', 'Covered by', 'Gap'], coverage.map((c) => [esc(c.item), badge(c.status), esc((c.by ?? []).join(', ')), esc(c.gap)]))],
    scenarios.length && ['results', 'Test results', `${results.length > 1 ? filters('results', results) : ''}${scenarios.map(scenarioCard).join('')}`],
    review.testIssues?.length && ['test-issues', 'Problems in the tests themselves', htmlTable(['Scenario', 'Reason'], review.testIssues.map((t) => [esc(t.scenario), esc(t.reason)]))],
    firstPartyApis.length && ['apis', 'APIs found', htmlTable(['Method', 'Endpoint', 'Status', 'Slowest', 'Seen on'], firstPartyApis.map((a) => [a.method, `<code>${esc(a.url)}</code>`, a.statuses.join(', '), seconds(a.slowestMs), esc(a.seenOn.join(', '))]))],
    review.scope && ['scope', 'Scope', `<div class="two">${[['Reviewed', review.scope.reviewed], ['Not reviewed', review.scope.notReviewed]].filter(([, l]) => l?.length).map(([t, l]) => `<div><h3>${t}</h3>${htmlList(l)}</div>`).join('')}</div>`],
    review.nextSteps?.length && ['next', 'Next steps', htmlList(review.nextSteps, 'ol')],
  ].filter(Boolean);
  const facts = [['Target', review.target], ['Date', date], ...Object.entries(review.environment ?? {})];

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(review.title)}</title><style>${CSS}</style></head><body>
<script>document.documentElement.classList.add('js')</script>
<header class="v-${review.verdict.status}"><div class="wrap"><h1>${esc(review.title)}</h1>
<p class="verdict"><strong>${esc(verdictLabel)}</strong> ${esc(review.verdict.reason)}</p>
<dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div></header>
<nav aria-label="Report sections"><div class="wrap">${sections.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</div></nav>
<main class="wrap"><p class="summary">${esc(review.summary)}</p>
<div class="tiles">${tiles.map(([t, n]) => `<div class="card tile"><span>${t}</span><strong data-count="${n}">${n}</strong></div>`).join('')}</div>
<div class="two charts">${totals.run ? resultsBar() : ''}${findings.length ? severityBars() : ''}</div>
${sections.map((s) => section(...s)).join('\n')}</main>
<script>${JS}</script></body></html>`;
}

const CSS = `
:root{color-scheme:light dark;--page:#f9f9f9;--card:#fff;--ink:#191919;--ink2:#5c5c5c;--line:#e0e0e0;--code:#f3f3f3;--accent:#1b64be;--good:#0aac23;--critical:#dc3c3d;--serious:#f18a59;--warning:#fbb315;--low:#257de0;--neutral:#8a8a8a}
@media(prefers-color-scheme:dark){:root{--page:#0b0b0b;--card:#191919;--ink:#efefef;--ink2:#a8a8a8;--line:#303030;--code:#101010;--accent:#84b9f3;--low:#338ced}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:4rem}
body{margin:0;background:var(--page);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:1080px;margin:0 auto;padding:0 1.25rem}
header{background:var(--card);border-top:6px solid var(--v);padding:2rem 0 1.5rem}
.v-pass{--v:var(--good)}.v-pass-with-issues{--v:var(--warning)}.v-fail{--v:var(--critical)}.v-blocked{--v:var(--neutral)}
h1{font-size:2rem;line-height:1.2;margin:0 0 .75rem;text-wrap:balance}h2{font-size:1.4rem;margin:0 0 1rem}h3{font-size:1.05rem;margin:0 0 .5rem}.body h3{font-size:.95rem;margin:1.1rem 0 .4rem}
.verdict{font-size:1.1rem;margin:0 0 1.25rem;max-width:75ch}.verdict strong{display:inline-block;border:2px solid var(--v);border-radius:6px;padding:.05rem .6rem;margin-right:.5rem}
.facts{display:flex;flex-wrap:wrap;gap:.75rem 2rem;margin:0}.facts dt,.tile span{color:var(--ink2);font-size:.875rem}.facts dd{margin:0;overflow-wrap:anywhere}
nav{position:sticky;top:0;z-index:2;background:var(--card);border-block:1px solid var(--line)}nav .wrap{display:flex;gap:1.25rem;overflow-x:auto}
nav a{color:var(--ink);text-decoration:none;padding:.7rem 0;white-space:nowrap}nav a:hover{color:var(--accent);text-decoration:underline}
.summary{font-size:1.1rem;max-width:75ch;margin:1.75rem 0;white-space:pre-line}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:1rem}.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:1rem 1.1rem;margin:0}
.tile{display:flex;flex-direction:column;justify-content:space-between}.tile strong{font-size:2rem;font-weight:600;line-height:1.3}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1rem}.charts{margin-top:1rem}
figcaption{font-weight:600;margin-bottom:.9rem}.stack{display:flex;gap:2px;height:28px}
.seg{border-radius:4px;min-width:6px;font-size:.85rem;font-weight:600;line-height:28px;padding-left:.5rem;color:#0b0b0b;flex-basis:0;transform-origin:left}.s-passed{background:var(--good)}.s-failed{background:#c93334;color:#fff}.s-not-run{background:#b5b5b5}
.seg:empty{padding:0}.legend{display:flex;flex-wrap:wrap;gap:.4rem 1.25rem;margin-top:.9rem}
.row{display:grid;grid-template-columns:6.5rem 1fr;align-items:center;padding:.2rem 0}.track{display:flex;align-items:center;gap:.5rem;border-left:1px solid var(--line);min-height:18px}
.bar{height:16px;border-radius:0 4px 4px 0;transform-origin:left}.b-critical{background:var(--critical)}.b-high{background:var(--serious)}.b-medium{background:var(--warning)}.b-low{background:var(--low)}.b-info{background:var(--neutral)}
section{margin:2.75rem 0}.badge{display:inline-flex;align-items:center;gap:.4rem;white-space:nowrap;font-size:.9rem}.badge svg{width:14px;height:14px;flex:none;fill:currentColor}
.i-critical,.i-failed{color:var(--critical)}.i-high{color:var(--serious)}.i-medium{color:var(--warning)}.i-low{color:var(--low)}.i-info,.i-not-run{color:var(--neutral)}.i-passed{color:var(--good)}
.filters{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem}.filters button{font:inherit;font-size:.9rem;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:99px;padding:.3rem .9rem;cursor:pointer}.filters [aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
details{background:var(--card);border:1px solid var(--line);border-radius:10px;margin-bottom:.6rem}summary{display:flex;align-items:center;gap:1rem;padding:.75rem 1rem;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}
summary::after{content:"";width:8px;height:8px;border:solid var(--ink2);border-width:0 2px 2px 0;transform:rotate(45deg);transition:transform .2s;flex:none}[open]>summary::after{transform:rotate(225deg)}
.finding .badge{min-width:5.5rem}.name{flex:1;min-width:0;overflow-wrap:anywhere}.id,.muted{color:var(--ink2);font-size:.9rem}.body{padding:0 1rem 1rem;border-top:1px solid var(--line)}
.body dl{display:grid;grid-template-columns:6rem 1fr;gap:.4rem 1rem;margin:1rem 0}.body dt{color:var(--ink2)}.body dd{margin:0;overflow-wrap:anywhere;white-space:pre-line}.body p{margin:.3rem 0}
pre{background:var(--code);border-radius:6px;padding:.8rem;overflow:auto;max-height:22rem;font-size:.85rem;white-space:pre-wrap;overflow-wrap:anywhere}code{font-size:.88em;overflow-wrap:anywhere}
img{max-width:100%;max-height:600px;object-fit:contain;object-position:left top;border:1px solid var(--line);border-radius:6px}.steps{list-style:none;padding:0}.steps li{display:flex;gap:.75rem;padding:.15rem 0}.steps .badge{min-width:5rem}
.scroll{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:10px}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.6rem .9rem;vertical-align:top}th{font-size:.875rem;color:var(--ink2)}tbody tr{border-top:1px solid var(--line)}
[hidden]{display:none!important}
@media(prefers-reduced-motion:no-preference){
.js .reveal{opacity:0;transform:translateY(16px);transition:opacity .5s ease-out,transform .5s ease-out}.js .reveal.in{opacity:1;transform:none}
.js .tile,.js .charts .card{animation:rise .5s ease-out backwards}.js .tile:nth-child(2){animation-delay:.07s}.js .tile:nth-child(3){animation-delay:.14s}.js .tile:nth-child(4){animation-delay:.21s}.js .tile:nth-child(n+5){animation-delay:.28s}
.js .bar,.js .seg{animation:grow .8s .3s cubic-bezier(.2,.7,.2,1) backwards}details[open]>.body{animation:rise .25s ease-out}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@keyframes rise{from{opacity:0;transform:translateY(12px)}}@keyframes grow{from{transform:scaleX(0)}}
@media print{nav,.filters{display:none}.js .reveal{opacity:1;transform:none}details,figure,tr{break-inside:avoid}pre{max-height:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

const JS = `
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const watcher = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); watcher.unobserve(e.target); }
}), { rootMargin: '0px 0px -5% 0px' });
document.querySelectorAll('.reveal').forEach((el) => watcher.observe(el));
if (!still) document.querySelectorAll('[data-count]').forEach((el) => {
  const end = Number(el.dataset.count), start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / 800));
    el.textContent = Math.round(end * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
document.querySelectorAll('.filters').forEach((group) => group.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  document.querySelectorAll('#' + group.dataset.target + ' .item').forEach((item) => {
    item.hidden = button.dataset.filter !== 'all' && item.dataset.kind !== button.dataset.filter;
  });
}));
let closed = [];
addEventListener('beforeprint', () => { closed = [...document.querySelectorAll('details:not([open])')]; closed.forEach((d) => { d.open = true; }); });
addEventListener('afterprint', () => closed.forEach((d) => { d.open = false; }));
`;

mkdirSync(args.out, { recursive: true });
writeFileSync(join(args.out, 'report.md'), markdown());
writeFileSync(join(args.out, 'report.html'), html());
console.log(`Wrote ${join(args.out, 'report.md')} and report.html: ${findings.length} findings, ${totals.run} scenarios (${totals.passed} passed, ${totals.failed} failed, ${totals.notRun} not run).`);
