/* Motion and interaction for the QA module pages and the overall report. Becomes qa-reports/assets/report.js.
   Load it in <head>, after Chart.js when the page has charts. Pages stay complete without it. */
(() => {
  const root = document.documentElement;
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (animate) root.classList.add('motion');

  const MODULES = window.reportModules ?? []; // from modules.js

  const $ = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector)!;
  const $$ = <T extends Element = HTMLElement>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: object = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };

  if (window.Chart) {
    const d = Chart.defaults;
    d.font.family = '"Mona Sans", "Segoe UI", system-ui, sans-serif';
    d.font.size = 13;
    d.color = '#4f6a83';
    d.borderColor = '#e3edf4';
    d.maintainAspectRatio = false;
    d.layout.padding = { left: 12 }; // room for the first slanted label
    d.animation = animate ? { duration: 1000, easing: 'easeOutQuart' } : false;
    d.datasets.doughnut.cutout = '70%';
    d.datasets.doughnut.borderWidth = 0;
    d.datasets.bar.maxBarThickness = 46;
    d.elements.bar.borderRadius = 6;
    d.plugins.legend.position = 'bottom';
    d.plugins.legend.labels.usePointStyle = true;
    d.plugins.legend.labels.boxHeight = 7;
    d.plugins.legend.labels.padding = 18;
    d.scales.linear.ticks = { ...d.scales.linear.ticks, precision: 0 };
  }

  const toneOf = (status: string) => {
    const s = status.trim().toUpperCase();
    if (/^PASS/.test(s)) return 'pass';
    if (/^FAIL/.test(s)) return 'fail';
    if (/^SKIP/.test(s)) return 'skip';
    return 'warn';
  };

  function addWave() {
    document.body.insertAdjacentHTML(
      'afterbegin',
      `<svg class="wave" viewBox="0 0 1440 460" preserveAspectRatio="none" aria-hidden="true">
        <path fill="#dceefa" d="M0 0h1440v300c-190 96-420 110-690 34S210 250 0 356z"/>
        <path fill="#d9f2ea" fill-opacity=".75" d="M0 0h1440v196c-240 104-470 60-720 14S190 214 0 268z"/>
      </svg>`
    );
  }

  function addRing(scope: ParentNode) {
    const box = $('.recommendation-box', scope);
    const card = $$('.metric-card', scope).find((c) => /pass rate/i.test($('.metric-title', c).textContent!));
    if (!box || !card) return;
    const rate = parseFloat($('.metric-value', card).textContent!);
    if (!Number.isFinite(rate)) return;
    const label = $('.metric-title', card).textContent!.trim().toLowerCase();
    const arc = rate > 0 ? `<circle class="arc" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${rate} 100"/>` : '';
    const ring = make('div', { className: 'ring' });
    ring.setAttribute('aria-hidden', 'true'); // the same number is in the cards below
    ring.innerHTML = `<svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/>${arc}</svg><b><span></span><small></small></b>`;
    $('span', ring).textContent = $('.metric-value', card).textContent!.trim();
    $('small', ring).textContent = /step/.test(label) ? 'steps passed' : 'pass rate';
    box.append(ring);
  }

  /** items: [{ status, label, el }] */
  function addTiles(items: ReportTile[], scope: ParentNode = document) {
    const box = $('.recommendation-box', scope);
    if (!box || !items.length) return;
    const wrap = make('div', { className: `tiles${items.length > 80 ? ' many' : ''}` });
    const totals: Record<string, number> = {};
    const step = Math.min(22, 800 / items.length);
    items.forEach(({ status, label, el }, i) => {
      totals[status] = (totals[status] || 0) + 1;
      const tile = make('span', { className: `tile ${toneOf(status)}`, title: `${status}: ${label}` });
      tile.style.setProperty('--d', String(Math.round(i * step)));
      tile.addEventListener('click', () => {
        const closed = el.closest('details');
        if (closed) closed.open = true;
        el.hidden = false;
        el.style.display = '';
        el.scrollIntoView({ behavior: animate ? 'smooth' : 'auto', block: 'center' });
        el.classList.add('found');
        setTimeout(() => el.classList.remove('found'), 2200);
      });
      wrap.append(tile);
    });
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', 'Scenarios listed below: ' + Object.entries(totals).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', '));
    box.append(wrap);
  }

  function setUpTables() {
    for (const table of $$('.section-card table')) {
      if ($$('thead th', table).length > 7) table.classList.add('wide');
      if (!table.closest('[style*="overflow-x"], .table-scroll')) {
        const wrap = make('div', { className: table.classList.contains('wide') ? 'table-x' : 'table-scroll' });
        if (table.classList.contains('wide')) wrap.style.overflowX = 'auto';
        table.replaceWith(wrap);
        wrap.append(table);
      }
    }
    for (const box of $$('.section-card [style*="overflow-x"]')) {
      box.tabIndex = 0;
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', 'Table, scrolls sideways');
    }
  }

  /** The scenario table is the one with a status column that the page filters, or the last of them. */
  function setUpScenarios(scope: ParentNode) {
    const statusIndex = (t: Element) => $$('thead th', t).findIndex((th) => /^(status|result)$/i.test(th.textContent!.trim()));
    const named = $<HTMLTableElement>('#testsTable', scope);
    const table = named || $<HTMLTableElement>('table[data-scenarios]', scope) || $$<HTMLTableElement>('.section-card table', scope).filter((t) => statusIndex(t) >= 0 && $$('thead th', t).length < 8).pop();
    if (!table) return;
    const col = statusIndex(table);
    const rows = $$<HTMLTableRowElement>('tbody tr', table).filter((r) => r.cells.length > col);
    const status = (row: HTMLTableRowElement) => row.cells[col].textContent!.trim();
    const titleCol = $$('thead th', table).findIndex((th) => /scenario (description|title|\/)|^scenario$/i.test(th.textContent!.trim()));
    addTiles(rows.map((el) => ({ el, status: status(el), label: el.cells[Math.max(titleCol, 1)].textContent!.trim() })), scope);

    let controls = $('.controls', scope);
    let apply = window.filterTests;
    if (!named || !apply) {
      const search = make('input', { type: 'search', className: 'search-input', placeholder: 'Search scenarios' });
      const select = make('select', { className: 'filter-select' }, make('option', { value: '', textContent: 'All statuses' }));
      for (const s of new Set(rows.map(status))) select.append(make('option', { value: s, textContent: s }));
      apply = () => {
        const text = search.value.trim().toLowerCase();
        for (const row of rows) {
          const show = row.textContent!.toLowerCase().includes(text) && (!select.value || status(row) === select.value);
          row.style.display = show ? '' : 'none';
        }
      };
      controls = make('div', { className: 'controls' }, search, select);
      (table.closest('.table-scroll') || table).before(controls);
    }
    const search = $('.search-input', controls);
    const select = $('.filter-select', controls);
    search.setAttribute('aria-label', 'Search scenarios');
    select.setAttribute('aria-label', 'Filter by status');
    const count = make('span', { className: 'count' });
    count.setAttribute('role', 'status');
    controls.append(count);
    const filter = apply;
    const update = () => {
      filter();
      const shown = rows.filter((r) => r.style.display !== 'none').length;
      count.textContent = shown ? `Showing ${shown} of ${rows.length}` : 'Nothing matches. Clear the search or pick another status.';
    };
    search.addEventListener('input', update);
    select.addEventListener('change', update);
    update();
  }

  function addTools() {
    const header = $('header');
    if (!header) return;
    const tools = make('div', { className: 'header-tools' });
    if (document.body.dataset.module) {
      const list = make('ul');
      for (const [name, path] of MODULES) {
        const link = make('a', { href: `../${path}`, textContent: name });
        if (path.startsWith(`${document.body.dataset.module}/`)) link.setAttribute('aria-current', 'page');
        list.append(make('li', {}, link));
      }
      const menu = make('details', { className: 'modules' }, make('summary', { className: 'btn', textContent: 'Modules' }), list);
      document.addEventListener('click', (e) => menu.contains(e.target as Node) || (menu.open = false));
      menu.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          menu.open = false;
          $('summary', menu).focus();
        }
      });
      tools.append(menu);
    }
    // Only the live report gets this one: the common report has its own buttons, and module pages have no PDF
    if (!document.body.dataset.module && !document.body.dataset.file) {
      const print = make('button', { type: 'button', className: 'btn', textContent: 'Print or save as PDF' });
      print.addEventListener('click', () => window.print());
      tools.append(print);
    }
    if (tools.children.length) header.append(tools);
    const measure = () =>
      root.style.setProperty('--header-h', getComputedStyle(header).position === 'sticky' ? `${header.offsetHeight}px` : '0px');
    new ResizeObserver(measure).observe(header);
    measure();
  }

  function setUpViewer() {
    const isShot = (a: Element) => /\.(png|jpe?g|webp)$/i.test(a.getAttribute('href') || '') || a.hasAttribute('data-shot');
    if (!$$('a').some(isShot)) return;
    const title = make('strong');
    const image = make('img');
    const original = make('a', { target: '_blank', textContent: 'Open original' });
    const close = make('button', { type: 'button', className: 'btn', textContent: 'Close' });
    const dialog = make('dialog', { className: 'viewer' }, make('div', { className: 'viewer-bar' }, title, original, close), image);
    document.body.append(dialog);
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
    document.addEventListener('click', (e) => {
      const link = e.target instanceof Element && e.target.closest('a');
      if (!link || dialog.contains(link) || !isShot(link) || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      const inner = $<HTMLImageElement>('img', link) || (document.getElementById(link.dataset.shot!) as HTMLImageElement); // a text link names its picture
      const src = link.hasAttribute('data-shot') ? inner.src : link.href;
      const caption = link.closest('.gallery-item')?.querySelector('.gallery-caption')?.textContent!.trim();
      title.textContent = caption || inner?.alt || link.closest('.defect-card')?.querySelector('.defect-title')?.textContent!.trim() || 'Screenshot';
      dialog.setAttribute('aria-label', title.textContent);
      image.src = src;
      image.alt = inner?.alt || title.textContent;
      original.href = src;
      original.hidden = src.startsWith('data:'); // browsers block opening data: pages
      dialog.showModal();
    });
  }

  function countUp() {
    const finish: (() => void)[] = [];
    for (const el of $$('.metric-value, .ring b span')) {
      const final = el.textContent!;
      const match = final.trim().match(/^(\d+(?:\.(\d+))?)(%?)$/);
      if (!match || +match[1] === 0) continue;
      let done = false;
      const end = () => {
        done = true;
        el.textContent = final;
      };
      finish.push(end);
      let start: number | undefined;
      const tick = (now: number) => {
        if (done) return;
        start ??= now;
        const t = Math.min(1, (now - start) / 1000);
        if (t === 1) return end();
        el.textContent = (Number(match[1]) * (1 - (1 - t) ** 4)).toFixed(match[2]?.length ?? 0) + match[3];
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    addEventListener('beforeprint', () => finish.forEach((end) => end()));
  }

  function reveal() {
    $$('.metric-card').forEach((card, i) => card.style.setProperty('--i', String(i)));
    const observer = new IntersectionObserver(
      (entries) =>
        entries.filter((e) => e.isIntersecting).forEach((e) => {
          e.target.classList.add('in');
          observer.unobserve(e.target);
          // Drop the helper classes so the hover transition applies again
          setTimeout(() => e.target.classList.remove('reveal', 'in'), 700);
        }),
      { rootMargin: '0px 0px -40px' }
    );
    for (const el of $$('.chart-card, .section-card')) {
      el.classList.add('reveal');
      observer.observe(el);
    }
  }

  function labelCharts(scope: ParentNode) {
    for (const canvas of $$('canvas', scope)) {
      const chart = Chart.getChart(canvas);
      if (!chart) continue;
      const { labels, datasets } = chart.data;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', datasets.map((s) => `${s.label ? `${s.label}: ` : ''}${labels.map((l, i) => `${l} ${s.data[i]}`).join(', ')}`).join('. '));
    }
  }

  /** The common report draws a module's charts when they scroll into view. A module page draws its own at once. */
  function setUpCharts(modules: HTMLElement[]) {
    if (!window.Chart) return;
    const waiting = new Map<Element, HTMLElement>();
    const draw = (grid: Element) => {
      const module = waiting.get(grid);
      if (!module) return;
      waiting.delete(grid);
      observer.unobserve(grid);
      window.moduleCharts?.[module.id]();
      labelCharts(module);
    };
    const observer = new IntersectionObserver((entries) => entries.filter((e) => e.isIntersecting).forEach((e) => draw(e.target)));
    if (window.moduleCharts) {
      for (const module of modules) {
        const grid = $('.charts-grid', module) || module;
        waiting.set(grid, module);
        observer.observe(grid);
      }
    } else {
      labelCharts(document);
    }
    // Charts drawn so far measured their labels before the font arrived. Once for the page, not per chart:
    // a redraw queued while printing would blank the PDF page
    document.fonts.ready.then(() => $$('canvas').forEach((canvas) => Chart.getChart(canvas)?.update()));
    addEventListener('beforeprint', () => {
      // Chrome prints the drawing commands, and some PDF viewers apply a canvas clear to the whole page.
      // Changed for every chart, because one drawn here for the first time clears its canvas at once
      const { clear } = Chart.prototype;
      Chart.prototype.clear = function (this: ReportChart) {
        this.ctx.fillStyle = '#fff';
        this.ctx.fillRect(0, 0, this.width, this.height);
      };
      for (const grid of [...waiting.keys()]) draw(grid); // paper shows every chart
      for (const canvas of $$('canvas')) {
        const chart = Chart.getChart(canvas);
        if (!chart) continue;
        chart.stop();
        chart.update('none'); // print the finished chart, not a frame of its animation
      }
      Chart.prototype.clear = clear;
    });
  }

  window.reportTools = { $, $$, make, addTiles, animate };

  document.addEventListener('DOMContentLoaded', () => {
    try {
      addWave();
      const modules = $$('.module'); // the combined report has many, a module page is one
      for (const scope of modules.length ? modules : [document]) addRing(scope);
      setUpTables();
      for (const scope of modules) setUpScenarios(scope);
      if (document.body.dataset.module) setUpScenarios(document);
      addTools();
      setUpViewer();
      setUpCharts(modules);
      if (animate) {
        reveal();
        countUp();
      }
    } catch (error) {
      root.classList.remove('motion'); // never leave content hidden
      throw error;
    }
  });
})();
