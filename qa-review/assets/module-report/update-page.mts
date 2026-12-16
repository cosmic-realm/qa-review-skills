import type { PageResult, PageState, Status, Suggestion, Verdict } from './types.mjs';

interface PageInput {
  html: string;
  run?: PageResult[];
  plan?: string[];
  saved?: Verdict;
  date: string;
}

/**
 * Puts the results of a test run and the saved QA verdict into one module page.
 * Playwright runs this in the browser, so it can't use anything from outside the function.
 *
 * run: the new results, or undefined to change only the verdict
 * plan: the key of every scenario the feature has now, or undefined when it is unknown
 * saved: this module's entry in verdicts.json, if there is one
 */
export default function updatePage({ html, run, plan, saved, date }: PageInput): { html: string; original?: Verdict; state: PageState } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const $ = <T extends Element = HTMLElement>(selector: string, from: ParentNode = doc) => from.querySelector<T>(selector)!;
  const $$ = <T extends Element = HTMLElement>(selector: string, from: ParentNode = doc) => [...from.querySelectorAll<T>(selector)];
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    el.append(...children);
    return el;
  };
  const text = (el?: Element | null) => el?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
  const heads = (t: Element) => $$('thead th', t).map(text);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  // The same choice of table as read-module.mts
  const statusAt = (t: Element) => heads(t).findIndex((h) => /^(status|result)$/i.test(h));
  const table =
    $<HTMLTableElement>('table[data-scenarios]') ??
    $<HTMLTableElement>('#testsTable') ??
    $$<HTMLTableElement>('.section-card table').filter((t) => statusAt(t) >= 0 && heads(t).length < 8).pop();
  if (!table) throw new Error('The page has no scenario table.');
  const column = (pattern: RegExp) => heads(table).findIndex((h) => pattern.test(h));
  const cols = {
    id: 0,
    status: statusAt(table),
    category: column(/^category/i),
    title: column(/^scenario (description|title)|^scenario( \/ step)?$/i),
    notes: column(/^(notes|evidence)/i),
  };
  const body = $('tbody', table);
  const rows = () => $$<HTMLTableRowElement>('tr', body).filter((row) => row.cells.length > cols.status);
  const statusOf = (row: HTMLTableRowElement): Status => {
    const value = text(row.cells[cols.status]).toUpperCase();
    return /^PASS/.test(value) ? 'PASS' : /^FAIL/.test(value) ? 'FAIL' : 'BLOCKED';
  };
  /** Says which results a verdict was given for. Another result needs another verdict. */
  const signature = () => {
    const list = rows();
    const notPassed = list.filter((r) => statusOf(r) !== 'PASS').map((r) => `${statusOf(r)} ${r.dataset.scenario ?? text(r.cells[cols.id])}`);
    return [`${list.length} scenarios`, ...notPassed.sort()].join(' | ');
  };

  const box = $('.recommendation-box');
  const heading = $('.recommendation-heading', box);
  const explanation = $('.recommendation-text', box);
  const badge = $('.badge-signoff');
  // The verdict that was written in the page by hand is kept for as long as its results hold
  let original: Verdict | undefined;
  if (!saved && !box.hasAttribute('data-suggested')) {
    original = {
      heading: text(heading),
      html: explanation.innerHTML.trim(),
      badge: text(badge),
      tone: doc.body.dataset.tone ?? 'warn',
      signoff: doc.body.dataset.signoff ?? 'warn',
      signature: signature(),
    };
  }
  const verdict = saved ?? original;

  if (run) {
    const byKey = new Map(rows().filter((r) => r.dataset.scenario).map((r) => [r.dataset.scenario!, r]));
    const tags = Boolean($('.tag-pass, .tag-fail, .tag-blocked', body));
    const ids = rows().map((r) => text(r.cells[cols.id]));
    const prefix = ids[0]?.replace(/\d+$/, '') || `${text($('.brand-logo'))}-`;
    let last = Math.max(0, ...ids.map((id) => Number(id.match(/\d+$/)?.[0] ?? 0)));

    for (const result of run) {
      let row = byKey.get(result.key);
      const before = row && statusOf(row);
      if (!row) {
        row = make('tr', '', ...heads(table).map(() => make('td', '', '—')));
        row.dataset.scenario = result.key;
        row.cells[cols.id].replaceChildren(make('strong', '', `${prefix}${String(++last).padStart(2, '0')}`));
        if (cols.category >= 0) row.cells[cols.category].textContent = result.category;
        row.cells[cols.title].textContent = result.name;
        body.append(row);
      }
      const tone = { PASS: 'pass', FAIL: 'fail', BLOCKED: tags ? 'blocked' : 'med' }[result.status];
      row.cells[cols.status].replaceChildren(make('span', tags ? `tag tag-${tone}` : `badge-${tone}`, result.status));
      row.dataset.ms = String(Math.round(result.ms));
      row.dataset.steps = `${result.passedSteps}/${result.totalSteps}`;
      // A note by hand stays while it is still true
      if (cols.notes >= 0 && before !== result.status) {
        row.cells[cols.notes].textContent = result.status === 'PASS' ? (before ? `Passed on ${date}` : '—') : result.error || `Did not finish on ${date}`;
      }
    }
    if (plan) for (const row of rows()) if (row.dataset.scenario && !plan.includes(row.dataset.scenario)) row.remove();
  }

  const list = rows();
  const count: Record<Status, number> = { PASS: 0, FAIL: 0, BLOCKED: 0 };
  for (const row of list) count[statusOf(row)]++;
  const total = list.length;
  /** Rounded, but never 100% while something did not pass. */
  const rate = (part: number, whole: number) => (whole ? `${(part === whole ? 100 : Math.min(99.9, (part / whole) * 100)).toFixed(1)}%` : '–');

  if (run) {
    const timed = list.filter((r) => r.dataset.scenario);
    const complete = timed.length && timed.every((r) => r.dataset.ms);
    const stepsOf = (at: 0 | 1) => timed.reduce((sum, r) => sum + Number(r.dataset.steps?.split('/')[at] ?? 0), 0);
    const [passedSteps, totalSteps] = [stepsOf(0), stepsOf(1)];
    const seconds = Math.round(timed.reduce((sum, r) => sum + Number(r.dataset.ms ?? 0), 0) / 1000);
    const toneOf = (bad: unknown, tone: string) => (bad ? tone : 'success');
    const cards: [pattern: RegExp, value: string | number, tone: string, title?: string][] = [
      [/^(total (scenarios|tests)|bdd scenarios)$/i, total, 'primary'],
      [/^passed/i, count.PASS, 'success'],
      [/^failed/i, count.FAIL, toneOf(count.FAIL, 'danger'), 'Failed'],
      [/^blocked/i, count.BLOCKED, toneOf(count.BLOCKED, 'warning'), 'Blocked'],
      [/^(scenario )?pass rate$/i, rate(count.PASS, total), toneOf(count.PASS < total, 'warning')],
      // These two need the timings of every scenario, so they wait until each one has run
      [/^step pass rate/i, complete ? rate(passedSteps, totalSteps) : '–', toneOf(complete && passedSteps < totalSteps, 'warning'), 'Step Pass Rate'],
      [/^total steps passed/i, complete ? passedSteps : '–', 'success'],
      [/^execution duration/i, complete ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : '–', ''],
    ];
    const grid = $('.metrics-grid');
    for (const [pattern, value, tone, title] of cards) {
      let card = $$('.metric-card', grid).find((c) => pattern.test(text($('.metric-title', c))));
      if (!card && value && title && /^(Failed|Blocked)$/.test(title)) {
        card = make('div', 'metric-card', make('div', 'metric-title', title), make('div', 'metric-value'));
        $$('.metric-card', grid).filter((c) => /^(passed|failed)/i.test(text($('.metric-title', c)))).pop()?.after(card);
      }
      if (!card) continue;
      if (title) $('.metric-title', card).textContent = title;
      const el = $('.metric-value', card);
      el.textContent = String(value);
      el.className = `metric-value${tone ? ` text-${tone}` : ''}`;
    }

    const title = $('.section-title, .section-header', table.closest('.section-card')!);
    const walker = doc.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const part = walker.currentNode as Text;
      part.data = part.data.replace(/\b\d+(?=[ -]([A-Z]+ )?scenarios?)/i, String(total));
    }
    for (const p of $$('.section-card p')) {
      if (!/^(No screenshots attached|Not passed:)/.test(text(p))) continue;
      const bad = count.FAIL + count.BLOCKED;
      p.textContent = bad ? `Not passed: ${plural(bad, 'scenario')}. Screenshots of the latest run are in the Cucumber report.` : 'No screenshots attached. Every scenario passed.';
    }

    const meta = $('.env-meta-card');
    let when = $('[data-last-run]', meta);
    if (!when) {
      when = make('div', 'env-meta-item', make('span', 'env-meta-label', 'Last Test Run'), make('span', 'env-meta-value'));
      when.setAttribute('data-last-run', '');
      meta.append(when);
    }
    $('.env-meta-value', when).textContent = `${date} (${run.length} of ${plural(total, 'scenario')})`;

    // The charts are drawn from the table. report.js adds the search box that the page's own script had
    table.removeAttribute('id');
    table.setAttribute('data-scenarios', '');
    for (const controls of $$('.controls')) controls.remove();
    const groups = new Map<string, Record<Status, number>>();
    for (const row of list) {
      const name = cols.category < 0 ? 'Scenarios' : text(row.cells[cols.category]).split(' / ')[0].split(' @')[0].replace(/^@/, '');
      const group = groups.get(name) ?? { PASS: 0, FAIL: 0, BLOCKED: 0 };
      group[statusOf(row)]++;
      groups.set(name, group);
    }
    const sorted = [...groups].sort(([, a], [, b]) => b.PASS + b.FAIL + b.BLOCKED - a.PASS - a.FAIL - a.BLOCKED);
    if (sorted.length > 8) {
      const rest = sorted.splice(7).map(([, g]) => g);
      const sum = (s: Status) => rest.reduce((n, g) => n + g[s], 0);
      sorted.push(['Other', { PASS: sum('PASS'), FAIL: sum('FAIL'), BLOCKED: sum('BLOCKED') }]);
    }
    const series: [status: Status, label: string, color: string][] = [['PASS', 'Passed', '#2e9e6b'], ['FAIL', 'Failed', '#d9485f'], ['BLOCKED', 'Blocked', '#c98a1b']];
    const shown = series.filter(([s]) => s !== 'BLOCKED' || count.BLOCKED);
    const configs = [
      {
        type: 'doughnut',
        data: {
          labels: shown.map(([s, label]) => `${label} (${count[s]})`),
          datasets: [{ data: shown.map(([s]) => count[s]), backgroundColor: shown.map(([, , color]) => color) }],
        },
      },
      {
        type: 'bar',
        data: {
          labels: sorted.map(([name]) => name),
          datasets: shown.map(([s, label, color]) => ({ label, data: sorted.map(([, g]) => g[s]), backgroundColor: color })),
        },
        options: { scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } },
      },
    ];
    for (const script of $$('body > script')) script.remove();
    const draw = $$('.charts-grid canvas').slice(0, 2).map((canvas, i) => {
      $('.chart-title', canvas.closest('.chart-card')!).textContent = ['Scenario results', 'Results by category'][i];
      return `new Chart(document.getElementById('${canvas.id}'), ${JSON.stringify(configs[i]).replace(/</g, '\\u003c')});`;
    });
    const script = make('script');
    script.textContent = `\n    ${draw.join('\n    ')}\n  `;
    doc.body.append(script, '\n');
  }

  // Verdict: the saved one while its results hold, or else a suggestion by fixed rules
  const now = signature();
  const defects = $$('table')
    .filter((t) => heads(t)[0] === 'Bug ID')
    .flatMap((t) => $$<HTMLTableRowElement>('tbody tr', t).map((r) => ({ id: text(r.cells[0]), severity: text(r.cells[2]), status: text(r.cells[heads(t).indexOf('Status')]) })));
  if (doc.body.dataset.defects !== 'info') {
    for (const card of $$('.defect-card')) defects.push({ id: text($('.defect-id', card)), severity: text($('.defect-header .badge', card)), status: 'Open' });
  }
  const open = defects.filter((d) => !/closed|fixed|resolved/i.test(d.status));
  const bad = list.filter((r) => statusOf(r) !== 'PASS');
  const serious = open.filter((d) => /high|critical|blocker/i.test(d.severity));
  const [wording, tone]: [string, Suggestion['choice']] =
    count.FAIL / total >= 0.1 || (count.FAIL && serious.length) ? ['Do not release', 'fail'] : bad.length || open.length ? ['Conditional sign-off', 'warn'] : ['Approve for release', 'pass'];
  const suggestion: Suggestion = {
    choice: tone,
    heading: wording,
    text: [
      `${count.PASS} of ${plural(total, 'scenario')} passed.`,
      bad.length && `Not passed: ${bad.slice(0, 5).map((r) => text(r.cells[cols.title])).join('; ')}${bad.length > 5 ? `; and ${bad.length - 5} more` : ''}.`,
      open.length ? `Open defects: ${open.map((d) => `${d.id} (${d.severity.replace(/ severity$/i, '')})`).join(', ')}.` : 'No open defects are listed.',
    ]
      .filter(Boolean)
      .join(' '),
  };
  const holds = verdict?.signature === now;
  if (verdict && holds) {
    heading.textContent = verdict.heading;
    explanation.innerHTML = verdict.html;
    if (badge) badge.textContent = verdict.badge;
    doc.body.dataset.tone = verdict.tone;
    doc.body.dataset.signoff = verdict.signoff;
    box.removeAttribute('data-suggested');
  } else {
    heading.textContent = `Suggested verdict: ${suggestion.heading}`;
    explanation.textContent = `${suggestion.text} Suggested by fixed rules from the test results. Waiting for QA sign-off.`;
    if (badge) badge.textContent = 'Waiting for QA sign-off';
    doc.body.dataset.tone = tone;
    doc.body.dataset.signoff = 'warn';
    box.setAttribute('data-suggested', '');
  }

  const end = doc.body.lastChild;
  if (end instanceof Text) end.data = '\n'; // or else every update adds an empty line
  return {
    html: `<!DOCTYPE html>\n${doc.documentElement.outerHTML}\n`,
    original,
    state: { counts: count, total, signature: now, suggestion, signedOff: holds, heading: text(heading), text: text(explanation) },
  };
}
