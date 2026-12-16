import type { Defect, ModuleSource, ReportModule, Totals } from './types.mjs';

/**
 * Turns one module page into a section of the common report, with ids that cannot clash with other modules.
 * Playwright runs this in the browser, so it can't use anything from outside the function.
 */
export default function readModule({ slug, name, html, shots }: ModuleSource): ReportModule {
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
  const heads = (table: Element) => $$('thead th', table).map(text);
  const container = $('.container');

  // Scenarios. The same choice of table as setUpScenarios in report.js
  const statusAt = (table: Element) => heads(table).findIndex((h) => /^(status|result)$/i.test(h));
  const table = $<HTMLTableElement>('table[data-scenarios]') ?? $<HTMLTableElement>('#testsTable') ?? $$<HTMLTableElement>('.section-card table').filter((t) => statusAt(t) >= 0 && heads(t).length < 8).pop();
  if (!table) throw new Error(`${slug} has no scenario table.`);
  table.setAttribute('data-scenarios', '');
  const results: Totals = { total: 0, passed: 0, failed: 0, other: {} };
  for (const row of $$<HTMLTableRowElement>('tbody tr', table)) {
    const status = text(row.cells[statusAt(table)]).toLowerCase();
    if (!status) continue;
    results.total++;
    if (/^pass/.test(status)) results.passed++;
    else if (/^fail/.test(status)) results.failed++;
    else results.other[status] = (results.other[status] ?? 0) + 1;
  }
  const typed = (label: RegExp) => {
    const card = $$('.metric-card').find((c) => label.test(text($('.metric-title', c))));
    return card ? parseFloat(text($('.metric-value', card))) : undefined;
  };

  // Defects: bug tables, and cards unless the page marks them as observations
  const defects: Defect[] = $$('table')
    .filter((t) => heads(t)[0] === 'Bug ID')
    .flatMap((t) => $$<HTMLTableRowElement>('tbody tr', t))
    .map((row) => ({ id: text(row.cells[0]), title: text(row.cells[1]), severity: text(row.cells[2]) }));
  if (doc.body.dataset.defects !== 'info') {
    for (const card of $$('.defect-card')) {
      defects.push({
        id: text($('.defect-id', card)),
        title: text($('.defect-title', card)),
        severity: text($('.defect-header .badge', card)).replace(/ severity$/i, ''),
      });
    }
  }

  // report.js adds one search box and filter to every scenario table
  for (const controls of $$('.controls')) controls.remove();

  // Screenshots: kept inside the report, and shown in a gallery when the page only links to them
  const isShot = /\.(png|jpe?g|webp)$/i;
  const shotId = (url: string) => {
    const at = shots.findIndex((s) => s.file === decodeURIComponent(url.split('/').pop()!));
    if (at < 0) throw new Error(`${slug}: ${url} is missing from its screenshots folder.`);
    return { at, id: `${slug}-shot-${at + 1}` };
  };
  const shown = new Set<number>();
  for (const img of $$('img', container)) {
    const { at, id } = shotId(img.getAttribute('src')!);
    img.setAttribute('src', shots[at].src);
    if (!shown.has(at)) img.id = id;
    shown.add(at);
  }
  const defectOf: Record<number, string> = {};
  for (const link of $$('a[href]', container)) {
    const href = link.getAttribute('href')!;
    if (!isShot.test(href)) continue;
    const { at, id } = shotId(href);
    defectOf[at] ??= text(link.closest('.defect-card')?.querySelector('.defect-id') ?? link.closest('tr')?.cells[0]);
    link.setAttribute('href', `#${id}`);
    link.dataset.shot = id;
    link.removeAttribute('target');
  }
  const unshown = shots.map((shot, at) => ({ ...shot, at })).filter(({ at }) => !shown.has(at));
  if (unshown.length) {
    const existing = $('.gallery-grid');
    const grid = existing ?? make('div', 'gallery-grid');
    for (const { file, src, at } of unshown) {
      const words = file.replace(/\.\w+$/, '').replace(/^\d+_/, '').replace(/_/g, ' ');
      const img = make('img');
      img.id = `${slug}-shot-${at + 1}`;
      img.alt = `${defectOf[at] ? `${defectOf[at]}: ` : ''}${words[0].toUpperCase()}${words.slice(1)}`;
      img.setAttribute('src', src);
      const link = make('a', '', img);
      link.setAttribute('href', `#${img.id}`);
      link.dataset.shot = img.id;
      grid.append(make('div', 'gallery-item', link, make('div', 'gallery-caption', img.alt)));
    }
    if (!existing) {
      const firstLong = $$('.section-card').find((s) => s.contains(table) || $$('table', s).some((t) => heads(t).length > 7))!;
      firstLong.before(make('div', 'section-card', make('div', 'section-title', 'Screenshots'), grid));
    }
  }

  // Long tables open on demand, so the modules stay easy to scan
  for (const section of $$('.section-card')) {
    if (!section.contains(table) && !$$('table', section).some((t) => heads(t).length > 7)) continue;
    const summary = make('summary', '', $('.section-header, .section-title', section));
    section.replaceWith(make('details', 'section-card fold', summary, ...section.childNodes));
  }

  // Ids and chart scripts
  for (const el of $$('[id]', container)) if (!el.id.startsWith(`${slug}-`)) el.id = `${slug}-${el.id}`;
  const charts = $$('body > script')
    .map((s) => `(() => {${s.textContent!.replace(/getElementById\((['"])/g, `getElementById($1${slug}-`)}})();`)
    .join('\n');

  const heading = make('h2', '', name);
  heading.id = `${slug}-name`;
  const about = make('div', 'brand-subtitle', `${text($('.brand-title'))} · ${text($('.brand-subtitle'))}`);
  const section = make(
    'section',
    'module',
    make('div', 'module-head', make('div', 'brand', $('.brand-logo'), make('div', '', heading, about)), $('.header-badges')),
    container
  );
  section.id = slug;
  section.setAttribute('aria-labelledby', heading.id);
  for (const key of ['tone', 'signoff', 'defects']) section.dataset[key] = doc.body.dataset[key] ?? '';

  return {
    slug,
    name,
    charts,
    results,
    defects,
    typed: { total: typed(/^total scenarios/i), passed: typed(/^passed/i), failed: typed(/^failed/i) },
    tone: section.dataset.tone ?? '',
    verdict: text($('.recommendation-heading', section)).replace(/^QA (Executive )?(Verdict|Recommendation): /i, ''),
    shots: shots.length,
    html: section.outerHTML,
  };
}
