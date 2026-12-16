const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const views = $$('[data-view]');
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Views. Without this script every view is simply shown below the last one.
function go(first) {
  let target;
  try {
    target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  } catch {}
  const view = target?.closest('[data-view]') ?? views[0];
  const show = () => {
    for (const v of views) v.hidden = v !== view;
    for (const a of $$('.bar nav a')) a.toggleAttribute('aria-current', a.hash === `#${view.id}`);
    if (!target || target === view) return scrollTo(0, 0);
    if (target.hidden || target.closest('[hidden]')) reset(view);
    if (target.matches('details')) target.open = true;
    target.scrollIntoView({ block: 'start' });
  };
  const changes = view?.hidden;
  if (!view) return;
  if (!first && changes && document.startViewTransition && !still.matches) document.startViewTransition(show);
  else show();
}
addEventListener('hashchange', () => go(false));
// Choosing a link twice should still bring its target into view.
addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (link && link.hash === location.hash) go(false);
});

// Search and filters.
const apply = (view) => {
  const words = ($('.tools input', view)?.value ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const kind = $('.chips [aria-pressed=true]', view)?.dataset.kind ?? '';
  let shown = 0;
  for (const item of $$('.item:not(.index .item)', view)) {
    const content = item.textContent.toLowerCase();
    item.hidden = (kind && item.dataset.kind !== kind) || !words.every((w) => content.includes(w));
    if (!item.hidden) shown += 1;
    const entry = item.id && $(`.index a[href="#${CSS.escape(item.id)}"]`, view);
    if (entry) entry.parentElement.hidden = item.hidden;
  }
  for (const group of $$('.group', view)) group.hidden = !$('.item:not([hidden])', group);
  $('.tools .empty', view).hidden = shown > 0;
};
function reset(view) {
  if (!$('.tools', view)) return;
  $('.tools input', view).value = '';
  $$('.chips button', view).forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0)));
  apply(view);
}
for (const tools of $$('.tools')) {
  const view = tools.closest('[data-view]');
  tools.addEventListener('input', () => apply(view));
  tools.addEventListener('click', (event) => {
    const chip = event.target.closest('.chips button');
    if (!chip) return;
    for (const b of $$('.chips button', tools)) b.setAttribute('aria-pressed', String(b === chip));
    apply(view);
  });
}

// The list of findings follows the reader.
if ($('.index')) {
  const watcher = new IntersectionObserver((entries) => {
    const top = entries.filter((e) => e.isIntersecting).at(-1);
    if (!top) return;
    for (const a of $$('.index a')) {
      const here = a.hash === `#${top.target.id}`;
      a.classList.toggle('here', here);
      if (here) {
        const box = $('.index');
        if (a.offsetTop < box.scrollTop || a.offsetTop + a.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = a.offsetTop - box.clientHeight / 3;
      }
    }
  }, { rootMargin: '-15% 0px -75% 0px' });
  $$('.split .finding').forEach((f) => watcher.observe(f));
}

// Tickets and the CSV list, ready for Jira or any other tracker.
const findings = JSON.parse($('#data')?.textContent ?? '[]');
const say = (text) => {
  $('#status').textContent = text;
  setTimeout(() => ($('#status').textContent = ''), 2500);
};
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const box = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(box);
    box.select();
    document.execCommand('copy');
    box.remove();
  }
}
addEventListener('click', async (event) => {
  const id = event.target.closest('[data-copy]')?.dataset.copy;
  const f = id && findings.find((x) => x.id === id);
  if (!f) return;
  const steps = (f.steps ?? []).map((s, i) => `${i + 1}. ${s}`).join('\n');
  await copy([`${f.id}: ${f.title}`, `Severity: ${f.severity}`, `Where: ${f.location}`, f.impact && `Impact: ${f.impact}`, steps && `Steps:\n${steps}`,
    `Expected: ${f.expected}`, `Actual: ${f.actual}`, `Proof:\n${f.evidence}`, `What to do: ${f.recommendation}`].filter(Boolean).join('\n\n'));
  say(`${f.id} copied`);
});
$('#csv')?.addEventListener('click', () => {
  // A leading quote stops a spreadsheet from running a cell as a formula.
  const cell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const fields = ['id', 'title', 'severity', 'area', 'location', 'impact', 'steps', 'expected', 'actual', 'evidence', 'recommendation'];
  const rows = findings.map((f) => fields.map((k) => cell(Array.isArray(f[k]) ? f[k].join('\n') : f[k])).join(','));
  const url = URL.createObjectURL(new Blob([`﻿${[fields.join(','), ...rows].join('\r\n')}`], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: 'findings.csv' }).click();
  URL.revokeObjectURL(url);
});

// Pictures at full size.
addEventListener('click', (event) => {
  const image = $('img', event.target.closest('.picture') ?? document.createElement('i'));
  const zoom = $('#zoom');
  if (image && zoom) {
    Object.assign($('img', zoom), { src: image.src, alt: image.alt });
    zoom.showModal();
  } else if (zoom?.open) zoom.close();
});

// Printing shows every view and opens what is folded, then puts it back.
let before;
addEventListener('beforeprint', () => {
  before = { hidden: views.filter((v) => v.hidden), closed: $$('[data-view] details:not([open])') };
  for (const v of views) v.hidden = false;
  if (document.body.dataset.print !== 'summary') before.closed.forEach((d) => (d.open = true));
  for (const image of $$('img[loading=lazy]')) image.loading = 'eager';
});
addEventListener('afterprint', () => {
  before?.hidden.forEach((v) => (v.hidden = true));
  before?.closed.forEach((d) => (d.open = false));
  delete document.body.dataset.print;
});
addEventListener('click', (event) => {
  const part = event.target.closest('[data-print]:not(body)')?.dataset.print;
  const menu = $('.menu');
  if (menu && !event.target.closest('.menu summary')) menu.open = false;
  if (!part) return;
  document.body.dataset.print = part;
  print();
});

if (views.length) go(true);
