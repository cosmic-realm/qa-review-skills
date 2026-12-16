// Crawls a site with a real browser and records its pages, forms, problems and the REST APIs it calls.
// It only opens pages: it never submits a form, clicks a button or calls an API by itself.
//
//   npx tsx tools/discover.mts --url https://example.com [--max-pages 15] [--api-host api.other.com] [--out discovery]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, type Response } from '@playwright/test';

interface FormField { label: string; name: string; type: string; required: boolean; placeholder?: string }
interface PageRecord {
  path: string;
  status: number;
  loadMs?: number;
  title?: string;
  headings?: string[];
  buttons?: string[];
  testIds?: string[];
  forms?: { name: string; fields: FormField[] }[];
  links?: string[];
  accessibility?: { rule: string; impact?: string | null; help: string; count: number; example?: string }[];
  screenshot?: string;
  redirectedTo?: string;
  error?: string;
  consoleErrors: string[];
  failedRequests: string[];
}
interface Endpoint {
  method: string;
  url: string;
  example: string;
  firstParty: boolean;
  queryParams: string[];
  statuses: number[];
  contentType: string;
  sendsAuth: boolean;
  slowestMs: number;
  calls: number;
  seenOn: string[];
  responseShape?: unknown;
}

const { values: args } = parseArgs({
  options: {
    url: { type: 'string' },
    'max-pages': { type: 'string', default: '15' },
    'api-host': { type: 'string', multiple: true, default: [] },
    out: { type: 'string', default: 'discovery' },
    'storage-state': { type: 'string' }, // saved Playwright login, for pages behind sign-in
  },
});
if (!args.url) {
  console.error('Usage: npx tsx tools/discover.mts --url <site> [--max-pages 15] [--api-host <host>]... [--out discovery]');
  process.exit(2);
}

// Opening these links could sign the session out or change data, even with a plain GET.
const UNSAFE_LINK = /log-?out|sign-?out|delete|remove|unsubscribe|cancel|deactivate/i;
const NOT_A_PAGE = /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|docx?|xlsx?|csv|exe|dmg|xml|json)$/i;
const API_PATH = /["'`]((?:https?:\/\/[\w.:-]+)?\/(?:[\w-]+\/)*(?:api|rest|graphql|v\d+)(?:\/[\w\-./${}:]*)?)["'`?]/g;
// Different customers share these domains, so only the exact host counts as the same site.
const SHARED_SUFFIX = /(github\.io|vercel\.app|netlify\.app|herokuapp\.com|pages\.dev|web\.app|azurewebsites\.net)$/;

const start = new URL(args.url);
const maxPages = Number(args['max-pages']);

function site(hostname: string): string {
  if (/^[\d.]+$/.test(hostname) || !hostname.includes('.') || SHARED_SUFFIX.test(hostname)) return hostname;
  const parts = hostname.split('.');
  const twoPartSuffix = /^(co|com|org|net|gov|ac|edu)$/.test(parts.at(-2) ?? '') && parts.at(-1)?.length === 2;
  return parts.slice(twoPartSuffix ? -3 : -2).join('.');
}
const isFirstParty = (url: URL): boolean =>
  site(url.hostname) === site(start.hostname) || args['api-host'].some((h) => h === url.hostname || h === url.host);

/** /orders/123 and /orders/456 are one endpoint. */
const template = (path: string): string =>
  path
    .split('/')
    .map((part) => (/^\d+$/.test(part) || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(part) || /^[0-9a-f]{16,}$/i.test(part) ? '{id}' : part))
    .join('/');

/** Field names and types only. Real values may be personal data, so they are not stored. */
function shape(value: unknown, depth = 0): unknown {
  if (value === null) return 'null';
  if (Array.isArray(value)) return value.length ? [depth > 3 ? '...' : shape(value[0], depth + 1)] : [];
  if (typeof value !== 'object') return typeof value;
  if (depth > 3) return '{...}';
  return Object.fromEntries(Object.entries(value).slice(0, 40).map(([k, v]) => [k, shape(v, depth + 1)]));
}

/** Drops the fragment, unless it is a client-side route (#/cart). */
function normalise(href: string, base?: string): URL | undefined {
  try {
    const url = new URL(href, base);
    if (!url.hash.startsWith('#/')) url.hash = '';
    return url;
  } catch {
    return undefined;
  }
}

const endpoints = new Map<string, Endpoint>();
const mentioned = new Map<string, string>();
const pages: PageRecord[] = [];
let current: PageRecord | undefined; // the page record that events belong to

async function onResponse(response: Response): Promise<void> {
  const owner = current;
  const request = response.request();
  const url = new URL(response.url());
  const type = request.resourceType();
  if (response.status() >= 400) owner?.failedRequests.push(`${response.status()} ${request.method()} ${url.origin}${url.pathname}`);

  if ((type === 'script' || type === 'document') && isFirstParty(url)) {
    const code = await response.text().catch(() => '');
    for (const [, path] of code.matchAll(API_PATH)) if (!mentioned.has(path)) mentioned.set(path, url.pathname);
    return;
  }
  if (type !== 'fetch' && type !== 'xhr') return;

  const key = `${request.method()} ${url.origin}${template(url.pathname)}`;
  const entry: Endpoint = endpoints.get(key) ?? {
    method: request.method(),
    url: `${url.origin}${template(url.pathname)}`,
    example: `${url.origin}${url.pathname}`,
    firstParty: isFirstParty(url),
    queryParams: [],
    statuses: [],
    contentType: response.headers()['content-type'] ?? '',
    sendsAuth: false,
    slowestMs: 0,
    calls: 0,
    seenOn: [],
    responseShape: undefined,
  };
  endpoints.set(key, entry);
  entry.calls += 1;
  entry.queryParams = [...new Set([...entry.queryParams, ...url.searchParams.keys()])];
  entry.statuses = [...new Set([...entry.statuses, response.status()])];
  if (owner) entry.seenOn = [...new Set([...entry.seenOn, owner.path])];
  entry.sendsAuth ||= Boolean((await request.allHeaders().catch((): Record<string, string> => ({}))).authorization);
  if (entry.firstParty && entry.responseShape === undefined && response.ok()) {
    entry.responseShape = await response.json().then((body) => shape(body), () => undefined);
  }
  await response.finished().catch(() => undefined);
  entry.slowestMs = Math.max(entry.slowestMs, Math.round(request.timing().responseEnd));
}

const browser = await chromium.launch();
const context = await browser.newContext({ storageState: args['storage-state'] });
// tsx wraps named functions in a helper that does not exist inside the browser. Define it, so page.evaluate works.
await context.addInitScript('globalThis.__name ??= (fn) => fn;');
const page = await context.newPage();
const pending = new Set<Promise<void>>();
page.on('response', (response) => {
  const job: Promise<void> = onResponse(response).catch(() => undefined).finally(() => pending.delete(job));
  pending.add(job);
});
page.on('console', (m) => {
  if (m.type() === 'error') current?.consoleErrors.push(m.text().slice(0, 300));
});
page.on('pageerror', (e) => {
  current?.consoleErrors.push(`Uncaught: ${e.message.slice(0, 300)}`);
});
page.on('dialog', (d) => d.dismiss().catch(() => undefined));

mkdirSync(join(args.out, 'screens'), { recursive: true });
const queue: URL[] = [start];
const seen = new Set(queue.map(String));
const skippedLinks = new Set<string>();

while (pages.length < maxPages) {
  const url = queue.shift();
  if (!url) break;
  const path = `${url.pathname}${url.search}${url.hash}`;
  const record: PageRecord = { path, status: 0, consoleErrors: [], failedRequests: [] };
  current = record;
  pages.push(record);
  try {
    const started = Date.now();
    const response = await page.goto(url.href, { waitUntil: 'load', timeout: 30_000 });
    record.loadMs = Date.now() - started;
    // A hash route returns no response, because the document does not reload.
    record.status = response?.status() ?? 200;
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    if (new URL(page.url()).origin !== start.origin) {
      record.redirectedTo = page.url();
      continue;
    }
    Object.assign(
      record,
      await page.evaluate(() => {
        const text = (el: Element) =>
          (el.getAttribute('aria-label') || (el as HTMLElement).innerText || (el as HTMLInputElement).value || '').trim().replace(/\s+/g, ' ').slice(0, 80);
        const list = (selector: string) => [...new Set([...document.querySelectorAll(selector)].map(text).filter(Boolean))].slice(0, 25);
        return {
          title: document.title,
          headings: list('h1,h2,h3'),
          buttons: list('button,[role=button],input[type=submit]'),
          testIds: [...document.querySelectorAll<HTMLElement>('[data-testid],[data-test]')].slice(0, 40).map((e) => e.dataset.testid || e.dataset.test || ''),
          forms: [...document.forms].map((form) => ({
            name: form.getAttribute('aria-label') || form.id || form.name || '',
            fields: ([...form.elements] as HTMLInputElement[])
              .filter((e) => e.matches('input:not([type=hidden]),select,textarea') && e.type !== 'submit')
              .map((e) => ({
                label: (e.labels?.[0]?.innerText || e.getAttribute('aria-label') || '').trim(),
                name: e.name || e.id,
                type: e.type,
                required: e.required,
                placeholder: e.placeholder || undefined,
              })),
          })),
          links: [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].map((a) => a.href),
        };
      }),
    );
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    record.accessibility = violations.map((v) => ({
      rule: v.id, impact: v.impact, help: v.help, count: v.nodes.length, example: v.nodes[0]?.target.join(' '),
    }));
    record.screenshot = `screens/${String(pages.length).padStart(2, '0')}.png`;
    await page.screenshot({ path: join(args.out, record.screenshot), fullPage: true });

    for (const href of record.links ?? []) {
      const next = normalise(href, page.url());
      if (!next || next.origin !== start.origin || seen.has(String(next)) || NOT_A_PAGE.test(next.pathname)) continue;
      if (UNSAFE_LINK.test(next.href)) {
        skippedLinks.add(next.href);
        continue;
      }
      seen.add(String(next));
      queue.push(next);
    }
    await page.waitForTimeout(250); // be gentle with the server
  } catch (error) {
    record.error = String(error instanceof Error ? error.message : error).split('\n')[0];
  } finally {
    await Promise.all(pending);
    delete record.links;
  }
}
await browser.close();

const apis = [...endpoints.values()].sort((a, b) => Number(b.firstParty) - Number(a.firstParty) || a.url.localeCompare(b.url));
const called = new Set(apis.map((a) => new URL(a.url).pathname));
const notCalled = [...mentioned]
  .filter(([path]) => !called.has(template(path.startsWith('http') ? normalise(path)?.pathname ?? path : path)))
  .map(([path, source]) => ({ path, source }));

const result = {
  target: start.href,
  discoveredAt: new Date().toISOString(),
  pages,
  apis,
  apisMentionedInCode: notCalled,
  skippedLinks: [...skippedLinks],
  pagesNotVisited: queue.map(String),
};
writeFileSync(join(args.out, 'discovery.json'), JSON.stringify(result, null, 2));

const lines = [
  `# Discovery: ${start.href}`,
  '',
  `${pages.length} pages visited, ${queue.length} more found but not visited, ${apis.filter((a) => a.firstParty).length} first-party API endpoints.`,
  '',
  '## Pages',
  ...pages.flatMap((p) => [
    '',
    `### ${p.path} (${p.error ? `could not load: ${p.error}` : `status ${p.status}, ${p.loadMs} ms`})`,
    ...(p.redirectedTo ? [`- Redirected off-site to ${p.redirectedTo}`] : []),
    ...(p.title !== undefined ? [`- Title: ${p.title || '(none)'}`] : []),
    ...(p.headings?.length ? [`- Headings: ${p.headings.join(' | ')}`] : []),
    ...(p.buttons?.length ? [`- Buttons: ${p.buttons.join(' | ')}`] : []),
    ...(p.testIds?.length ? [`- Test ids: ${p.testIds.join(', ')}`] : []),
    ...(p.forms ?? []).map(
      (f) => `- Form ${f.name || '(unnamed)'}: ${f.fields.map((x) => `${x.label || `${x.name} (no label)`} [${x.type}${x.required ? ', required' : ''}]`).join(', ')}`,
    ),
    ...p.consoleErrors.map((e) => `- Console error: ${e}`),
    ...p.failedRequests.map((e) => `- Failed request: ${e}`),
    ...(p.accessibility ?? []).map((v) => `- Accessibility (${v.impact}): ${v.help}, ${v.count}x, e.g. \`${v.example}\``),
    ...(p.screenshot ? [`- Screenshot: ${p.screenshot}`] : []),
  ]),
  '',
  '## APIs the site called',
  '',
  '| Method | Endpoint | Status | Slowest | Auth header | Query | Seen on |',
  '|---|---|---|---|---|---|---|',
  ...apis
    .filter((a) => a.firstParty)
    .map((a) => `| ${a.method} | ${a.url} | ${a.statuses.join(', ')} | ${a.slowestMs} ms | ${a.sendsAuth ? 'yes' : 'no'} | ${a.queryParams.join(', ') || '-'} | ${a.seenOn.join(', ')} |`),
  '',
  'Response field names and types are under `apis[].responseShape` in discovery.json.',
  '',
  '## API paths in the site\'s code that were not called (unconfirmed)',
  ...(notCalled.length ? notCalled.map((m) => `- ${m.path} (in ${m.source})`) : ['None.']),
  '',
  '## Third-party APIs (out of scope: do not test)',
  ...(apis.some((a) => !a.firstParty) ? apis.filter((a) => !a.firstParty).map((a) => `- ${a.method} ${a.url}`) : ['None.']),
  '',
  '## Not visited',
  ...(queue.length ? queue.slice(0, 50).map((u) => `- ${u}`) : ['Nothing left over.']),
  ...[...skippedLinks].map((u) => `- ${u} (skipped: may change data or end the session)`),
];
writeFileSync(join(args.out, 'discovery.md'), `${lines.join('\n')}\n`);
console.log(`Wrote ${join(args.out, 'discovery.md')} and discovery.json (${pages.length} pages, ${apis.length} endpoints).`);
if (pages.every((p) => p.error)) process.exit(1);
