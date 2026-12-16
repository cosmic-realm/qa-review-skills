// Lays out the report. The summary answers "can we release?" for a boss or client; the other views hold the proof.
import { readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { type Action, type Criterion, DECISIONS, type Finding, type Report, type Scenario, scenariosOf, SEVERITIES } from './data.mjs';
import { badge, esc, icon, imageSrc, isImage, label, list, picture, plural, pre, seconds, shell, table } from './html.mjs';
import { renderMarkdown } from './markdown.mjs';

type View = [id: string, name: string, count: number | undefined, body: string];
const anchor = (id: string): string => `f-${id.replace(/[^\w-]/g, '-')}`;
const section = (title: string, body: string, note = '', className = ''): string =>
  `<section class="${className}"><h2>${title}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</section>`;

export function page(report: Report): string {
  const { review, findings, scenarios, endpoints, totals, pathOf } = report;
  const coverage = review.coverage ?? [];
  const serious = findings.filter((f) => f.severity === 'critical' || f.severity === 'high');
  const features = [...new Set(scenarios.map((s) => s.feature))];
  const findingsFor = (s: Scenario): Finding[] => (s.status === 'failed' ? findings.filter((f) => scenariosOf(f).includes(s.name)) : []);
  const numberOf = (s: Scenario): number => scenarios.indexOf(s) + 1;
  const toFinding = (f: Finding, text = f.id): string => `<a href="#${anchor(f.id)}" title="${esc(f.title)}">${esc(text)}</a>`;

  // Plain text from findings.json: mentions of a finding and web addresses become links, and nothing else is formatted.
  const known = new Map(findings.map((f) => [f.id, f]));
  const ids = [...known.keys()].sort((a, b) => b.length - a.length).map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const linkable = new RegExp(`(https?://[^\\s<>"'{}]+[^\\s<>"'{}.,;:)])${ids.length ? `|(?<![\\w-])(${ids.join('|')})(?![\\w-])` : ''}`, 'g');
  const text = (value: unknown): string => {
    const raw = String(value ?? '');
    let out = '';
    let at = 0;
    for (const m of raw.matchAll(linkable)) {
      const finding = known.get(m[0]);
      out += esc(raw.slice(at, m.index)) + (finding ? toFinding(finding) : `<a href="${esc(m[0])}" target="_blank" rel="noopener noreferrer">${esc(m[0])}</a>`);
      at = m.index + m[0].length;
    }
    return out + esc(raw.slice(at));
  };
  const paragraphs = (value: string): string => value.split(/\n+/).map((p) => `<p>${text(p)}</p>`).join('');
  const items = (values: string[], tag: 'ul' | 'ol' = 'ul'): string => list(values.map(text), tag);
  const longDate = new Date(`${report.date}T00:00:00Z`);
  const date = Number.isNaN(longDate.getTime()) ? report.date : longDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  const severityCounts = SEVERITIES.filter((s) => totals.severity[s]).map((s): [string, number] => [s, totals.severity[s]]);

  // ------------------------------------------------------------------ Summary

  const decision = review.verdict.label ?? DECISIONS[review.verdict.status];
  const tag = `<header class="tag-row"><div class="tag t-${review.verdict.status}"><div class="tag-body">
<h1>${esc(review.title)}</h1>
<p class="decision">${esc(decision)}</p>
<p class="reason">${esc(review.verdict.reason)}</p>
<dl><div><dt>Checked</dt><dd>${esc(review.target)}</dd></div><div><dt>Date</dt><dd>${esc(date)}</dd></div>${review.preparedBy ? `<div><dt>Prepared by</dt><dd>${esc(review.preparedBy)}</dd></div>` : ''}</dl>
</div></div></header>`;

  const first = serious.length
    ? `<ol class="first">${serious.map((f) => `<li>${icon(f.severity)}<div>${toFinding(f, f.title)}<span>${label(f.severity)}${f.area ? `, ${esc(f.area.toLowerCase())}` : ''}</span></div></li>`).join('')}</ol>`
    : `<p>No critical or high problems were found.${findings.length ? ` The ${plural(findings.length, 'smaller finding is', 'smaller findings are')} under Findings.` : ''}</p>`;
  const lede = `<section class="lede"><div class="words"><h2>In short</h2>${paragraphs(review.summary)}${findings.length ? `<p class="counts">${severityCounts.map(([s, n]) => badge(s, `${n} ${s}`)).join('')}</p>` : ''}</div><div><h2>${serious.length ? 'Fix these first' : 'Nothing serious is open'}</h2>${first}</div></section>`;

  /** One square for every test, or for every finding when nothing was run. */
  function map(): string {
    const shape = (kind: string, href: string, title: string, at: number): string =>
      `<a class="cell c-${kind.replace(' ', '-')}" style="--at:${at.toFixed(3)}" href="#${href}" tabindex="-1" title="${esc(title)}" aria-label="${esc(title)}">${icon(kind)}</a>`;
    if (scenarios.length) {
      const rows = features.map((feature, i) => {
        const own = scenarios.filter((s) => s.feature === feature);
        const causes = [...new Set(own.flatMap(findingsFor))];
        const passed = own.filter((s) => s.status === 'passed').length;
        return `<li><a class="area" href="#feature-${i + 1}">${esc(feature)}</a><div class="cells">${own.map((s) => shape(s.status, `s-${numberOf(s)}`, `${label(s.status)}: ${s.title}`, numberOf(s) / scenarios.length)).join('')}</div>
<span class="tally">${passed} of ${own.length} passed</span><span class="causes">${causes.map((f) => toFinding(f)).join(' ')}</span></li>`;
      });
      const legend = (['passed', 'failed', 'not run'] as const).map((k): [string, number] => [k, k === 'not run' ? totals.notRun : totals[k]]).filter(([, n]) => n);
      return section('Every test, by area', `<p class="legend">${legend.map(([k, n]) => `<span><i class="cell c-${k.replace(' ', '-')}">${icon(k)}</i>${n} ${k}</span>`).join('')}</p><ul class="map">${rows.join('')}</ul>`,
        'Each square is one test. Choose one to see its steps and proof. The numbers on the right name the problems behind the failures.', 'evidence');
    }
    if (findings.length < 2) return '';
    const areas = [...new Set(findings.map((f) => f.area ?? 'General'))];
    const legend = SEVERITIES.filter((s) => totals.severity[s]);
    return section('Where the problems are', `<p class="legend">${legend.map((s) => `<span><i class="cell c-${s}">${icon(s)}</i>${totals.severity[s]} ${s}</span>`).join('')}</p><ul class="map plain">${areas
      .map((area) => {
        const own = findings.filter((f) => (f.area ?? 'General') === area);
        return `<li><span class="area">${esc(area)}</span><div class="cells">${own.map((f) => shape(f.severity, anchor(f.id), `${f.id}, ${f.severity}: ${f.title}`, findings.indexOf(f) / findings.length)).join('')}</div><span class="causes">${own.map((f) => toFinding(f)).join(' ')}</span></li>`;
      })
      .join('')}</ul>`, 'Each square is one problem. Choose one to read it.', 'evidence');
  }

  function criteria(): string {
    const agreed = review.exitCriteria;
    const none = (n: number, what: string): Criterion => ({ criterion: `No ${what} problem is open`, target: '0', actual: String(n), met: n === 0 });
    const covered = coverage.filter((c) => c.status === 'covered').length;
    const ran = scenarios.length - totals.notRun;
    const common: Criterion[] = [
      none(totals.severity.critical, 'critical'), none(totals.severity.high, 'high'),
      ...(scenarios.length ? [
        { criterion: 'Every planned test ran', target: String(scenarios.length), actual: String(ran), met: !totals.notRun },
        { criterion: 'Every test passes', target: String(scenarios.length), actual: String(totals.passed), met: totals.passed === scenarios.length },
      ] : []),
      ...(coverage.length ? [{ criterion: 'Everything in scope is fully covered', target: String(coverage.length), actual: String(covered), met: covered === coverage.length }] : []),
    ];
    const rows = (agreed ?? common).map((c) => [text(c.criterion), esc(c.target), esc(c.actual), badge(c.met === undefined ? 'not checked' : c.met ? 'met' : 'not met')]);
    return section(scenarios.length ? 'Release criteria' : 'Criteria for going ahead', table(['Criterion', 'Target', 'Actual', 'Result'], rows, 'criteria'), agreed ? '' : 'No criteria were agreed before testing, so these are common ones. Replace them with your own for the next round.');
  }

  const actions = (review.nextSteps ?? []).map((a): Action => (typeof a === 'string' ? { action: a } : a));
  const owned = actions.some((a) => a.owner || a.due);
  const summary = [
    lede, map(), criteria(),
    review.openQuestions?.length && section('Decisions we need from you', items(review.openQuestions, 'ol')),
    review.risks?.length && section('Risks that remain', table(['Risk', 'Likelihood', 'Impact', 'What reduces it', 'Owner'],
      review.risks.map((r) => [text(r.risk), badge(r.likelihood), badge(r.impact), text(r.mitigation), `<span class="keep">${esc(r.owner ?? 'Not assigned')}</span>`]))),
    actions.length && section('What happens next', owned
      ? table(['Step', 'Owner', 'Due'], actions.map((a) => [text(a.action), esc(a.owner ?? 'Not assigned'), esc(a.due ?? 'No date')]))
      : items(actions.map((a) => a.action), 'ol')),
    review.signOff?.length && section('Sign-off', table(['Role', 'Name', 'Decision', 'Date'], review.signOff.map((s) => [esc(s.role), esc(s.name), esc(s.decision), esc(s.date)]), 'sign')),
  ].filter(Boolean).join('\n');

  // ------------------------------------------------------------------ Findings

  const tools = (kinds: [string, number][], what: string, extra = ''): string => `<div class="tools">
<div class="chips" role="group" aria-label="Show">${kinds.length > 1 ? `<button type="button" aria-pressed="true" data-kind="">All</button>${kinds.map(([k, n]) => `<button type="button" aria-pressed="false" data-kind="${k}">${icon(k)}${label(k)} ${n}</button>`).join('')}` : ''}</div>
<label>Search <input type="search" placeholder="${what}"></label>${extra}<p class="empty" hidden>Nothing matches. Clear the search or choose All.</p></div>`;

  function findingArticle(f: Finding): string {
    const failing = scenarios.filter((s) => s.status === 'failed' && scenariosOf(f).includes(s.name));
    return `<article class="finding item" id="${anchor(f.id)}" data-kind="${f.severity}">
<h2><span>${esc(f.id)}</span> ${esc(f.title)}</h2>
<p class="meta">${badge(f.severity)}${f.area ? `<span>${esc(f.area)}</span>` : ''}<code>${esc(f.location)}</code><button type="button" class="quiet" data-copy="${esc(f.id)}">Copy as ticket</button></p>
${f.impact ? `<p class="impact">${text(f.impact)}</p>` : ''}
<div class="compare"><div><h3>Expected</h3><p>${text(f.expected)}</p></div><div class="actual"><h3>Actual</h3><p>${text(f.actual)}</p></div></div>
${f.steps?.length ? `<h3>Steps to reproduce</h3>${items(f.steps, 'ol')}` : ''}
<h3>Proof</h3>${pre(f.evidence)}${f.screenshot && isImage(f.screenshot) ? picture(imageSrc(pathOf(f.screenshot)), `${f.id}: ${f.title}`) : ''}
<h3>What to do</h3><p>${text(f.recommendation)}</p>
${failing.length ? `<details><summary>${plural(failing.length, 'failing test')}</summary>${list(failing.map((s) => `<a href="#s-${numberOf(s)}">${esc(s.title)}</a>`))}</details>` : ''}</article>`;
  }
  const findingsView = findings.length
    ? `${tools(severityCounts, 'cart, 500, /contact', '<button type="button" id="csv">Download list (CSV)</button>')}
<div class="split"><nav class="index" aria-label="Findings"><ol>${findings.map((f) => `<li class="item" data-kind="${f.severity}"><a href="#${anchor(f.id)}">${icon(f.severity)}<span>${esc(f.title)}</span></a></li>`).join('')}</ol></nav><div>${findings.map(findingArticle).join('')}</div></div>`
    : '<p>No problems were found in what was checked.</p>';

  // ------------------------------------------------------------------ Evidence

  function scenarioRow(s: Scenario): string {
    const proof = s.attachments.map((a) => (/^image\/(png|jpeg|webp)$/.test(a.type) ? picture(`data:${a.type};base64,${a.data}`, `Page when the test "${s.title}" failed`) : pre(a.data))).join('');
    const causes = findingsFor(s);
    return `<details class="item test" id="s-${numberOf(s)}" data-kind="${s.status}"><summary>${badge(s.status)}<span class="name">${esc(s.title)}</span><span class="time">${seconds(s.durationMs)}</span></summary><div>
${causes.length ? `<p>Caused by ${causes.map((f) => toFinding(f, `${f.id}: ${f.title}`)).join(', ')}</p>` : ''}
<ol class="steps">${s.steps.map((x) => `<li>${icon(x.status)}<span>${esc(x.text)}${x.status === 'passed' ? '' : ` <em>(${esc(x.status)})</em>`}</span></li>`).join('')}</ol>
${s.error ? `<h3>Error</h3>${pre(s.error)}` : ''}${proof ? `<h3>Proof</h3>${proof}` : ''}${s.tags.length ? `<p class="note">Tags: ${esc(s.tags.join(' '))}</p>` : ''}</div></details>`;
  }
  const outcomes = ([['passed', totals.passed], ['failed', totals.failed], ['not run', totals.notRun]] as [string, number][]).filter(([, n]) => n);
  const evidence = [
    scenarios.length && `${tools(outcomes, 'search, price, @api')}<p class="note">${plural(scenarios.length, 'test')} took ${seconds(totals.durationMs)} in total.</p>${features
      .map((feature, i) => `<section class="group" id="feature-${i + 1}"><h2>${esc(feature)}</h2>${scenarios.filter((s) => s.feature === feature).map(scenarioRow).join('')}</section>`)
      .join('')}`,
    review.testIssues?.length && section('Failures caused by the tests, not the product', table(['Test', 'Reason'], review.testIssues.map((t) => [esc(t.scenario), text(t.reason)]))),
    endpoints.length && section('APIs the product uses', table(['Method', 'Address', 'Answers seen', 'Slowest', 'Seen in'], endpoints.map((a) => [a.method, `<code>${esc(a.url)}</code>`, esc(a.statuses.join(', ')), seconds(a.slowestMs), esc(a.seenOn.join(', '))]))),
  ].filter(Boolean).join('\n');

  // ------------------------------------------------------------------ Proposed test cases, scope and files

  const cases = (review.testCases ?? []).map((c) => `<article class="finding"><h2><span>${esc(c.id)}</span> ${esc(c.title)}</h2>
${c.covers ? `<p class="meta"><span>Covers ${text(c.covers)}</span></p>` : ''}${c.precondition ? `<h3>Before you start</h3><p>${text(c.precondition)}</p>` : ''}<h3>Steps</h3>${items(c.steps, 'ol')}${c.data ? `<h3>Data</h3><p>${text(c.data)}</p>` : ''}<h3>Expected result</h3><p>${text(c.expected)}</p></article>`).join('');

  const listed = (title: string, values?: string[]): string => (values?.length ? `<div><h2>${title}</h2>${items(values)}</div>` : '');
  const environment = Object.entries(review.environment ?? {});
  const scope = [
    (review.scope?.reviewed?.length || review.scope?.notReviewed?.length) && `<section class="pair">${listed('Checked', review.scope.reviewed)}${listed('Not checked', review.scope.notReviewed)}</section>`,
    coverage.length && section('How well each part is covered', table(['Part', 'Coverage', 'Checked by', 'What is missing'], coverage.map((c) => [text(c.item), badge(c.status), (c.by?.length ?? 0) > 1 ? list((c.by ?? []).map(esc)) : esc(c.by?.[0]), text(c.gap)]))),
    (review.deviations?.length || review.entryCriteria?.length) && `<section class="pair">${listed('Changes from the plan', review.deviations)}${listed('Agreed before testing', review.entryCriteria)}</section>`,
    environment.length && section('How it was tested', table(['Detail', 'Value'], [['Target', text(review.target)], ...environment.map(([k, v]) => [esc(k), text(v)])])),
  ].filter(Boolean).join('\n');

  /** Documents are shown inside the report, so that there is only one file to send. */
  function attachment(f: { path: string; about: string }, i: number): string {
    const path = pathOf(f.path);
    const type = extname(path).toLowerCase();
    const body = type === '.md' ? `<div class="prose">${renderMarkdown(readFileSync(path, 'utf8'), path, `file-${i}-`, 3)}</div>`
      : isImage(path) ? picture(imageSrc(path), f.about)
      : /^\.(feature|ts|mts|js|mjs|json|txt|csv|sql|ya?ml|java|py)$/.test(type) && statSync(path).size < 200_000 ? pre(readFileSync(path, 'utf8'))
      : '<p>This file is sent separately.</p>';
    return `<section><h2>${esc(f.about)}</h2>${type === '.md' ? '' : `<p class="note">${esc(basename(f.path))}</p>`}${body}</section>`;
  }

  const candidates: View[] = [
    ['summary', 'Summary', undefined, summary],
    ['findings', 'Findings', findings.length, findingsView],
    ['cases', 'Test cases', review.testCases?.length, cases],
    ['evidence', 'Test evidence', scenarios.length || undefined, evidence],
    ['scope', 'Scope and coverage', undefined, scope],
    ['files', 'Documents', review.files?.length, (review.files ?? []).map(attachment).join('')],
  ];
  const views = candidates.filter(([, , , body]) => body);
  const data = JSON.stringify(findings.map(({ screenshot: _, ...f }) => f)).replace(/</g, '\\u003c');

  return shell(esc(review.title), 'report', `<div class="bar"><div class="wrap">
<nav aria-label="Report">${views.map(([id, name, n]) => `<a href="#${id}">${name}${n ? ` <small>${n}</small>` : ''}</a>`).join('')}</nav>
<details class="menu"><summary><span>Save as </span>PDF</summary><div><button type="button" data-print="summary">Summary only</button><button type="button" data-print="all">Full report</button></div></details></div></div>
<main>${views.map(([id, name, , body]) => `<div class="view" id="${id}" data-view>${id === 'summary' ? tag : `<h1 class="wrap view-title">${name}</h1>`}<div class="wrap">${body}</div></div>`).join('\n')}</main>
<dialog id="zoom" aria-label="Picture"><button type="button" autofocus>Close</button><img alt=""></dialog>
<p id="status" role="status"></p><script type="application/json" id="data">${data}</script>`);
}
