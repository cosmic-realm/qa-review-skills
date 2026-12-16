import { After, AfterAll, Before, BeforeAll, setDefaultTimeout, Status } from '@cucumber/cucumber';
import { chromium, devices, firefox, request, webkit, type Browser } from '@playwright/test';
import { ApiClient } from '../api/api-client';
import { PageTraffic } from '../api/page-traffic';
import { env } from '../config/env';
import { savedSession } from './session';
import type { QaWorld } from './world';

// Cucumber's limit must be longer than Playwright's, or its vague timeout hides Playwright's useful one.
setDefaultTimeout(env.timeoutMs * 3);

let browser: Browser | undefined;
let started = 0;

async function getBrowser(): Promise<Browser> {
  browser ??= await { chromium, firefox, webkit }[env.browser].launch({ headless: env.headless });
  return browser;
}

BeforeAll(() => {
  if (env.allowWrites) console.log(`ALLOW_WRITES is on: tests may change data at ${env.apiBaseUrl}`);
});

Before(async function (this: QaWorld, { pickle }) {
  started += 1;
  if (env.isProduction && !pickle.tags.some((tag) => tag.name === '@prodsafe')) {
    throw new Error(`"${pickle.name}" is not tagged @prodsafe, so it may not run in production.`);
  }
  this.requestContext = await request.newContext({
    baseURL: env.apiBaseUrl,
    timeout: env.timeoutMs,
    extraHTTPHeaders: env.apiToken ? { Authorization: `Bearer ${env.apiToken}` } : {},
  });
  this.api = new ApiClient(this.requestContext, (text) => this.attach(text, 'text/plain'));
});

// The first scenario may also have to sign in, so this hook gets more time.
Before({ tags: '@web', timeout: env.timeoutMs * 6 }, async function (this: QaWorld, { pickle }) {
  const tagged = (name: string) => pickle.tags.some((tag) => tag.name === name);
  const open = await getBrowser();
  this.context = await open.newContext({
    ...(tagged('@mobile') ? devices['iPhone 13'] : {}),
    baseURL: env.baseUrl,
    storageState: tagged('@noauth') ? undefined : await savedSession(open),
  });
  this.context.setDefaultTimeout(env.timeoutMs);
  // tsx wraps named functions in a helper that does not exist inside the browser. Define it, so page.evaluate works.
  await this.context.addInitScript('globalThis.__name ??= (fn) => fn;');
  this.page = await this.context.newPage();
  this.traffic = new PageTraffic(this.page);
  this.page.on('console', (message) => {
    if (message.type() === 'error') this.consoleErrors.push(message.text());
  });
  this.page.on('pageerror', (error) => this.consoleErrors.push(`Uncaught: ${error.message}`));
  this.page.on('response', (response) => {
    if (response.status() >= 400) {
      this.failedRequests.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
});

After(async function (this: QaWorld, { result }) {
  try {
    if (result?.status === Status.FAILED && this.hasPage) {
      this.attach(await this.page.screenshot({ fullPage: true }), 'image/png');
      this.attach(`Page: ${this.page.url()}`, 'text/plain');
      if (this.consoleErrors.length) this.attach(`Console errors:\n${this.consoleErrors.join('\n')}`, 'text/plain');
      if (this.failedRequests.length) this.attach(`Failed requests:\n${this.failedRequests.join('\n')}`, 'text/plain');
    }
    attachApiCalls(this);
  } finally {
    await this.context?.close();
    await this.requestContext?.dispose();
  }
});

/** The report builds its list of endpoints from these. Queries are dropped, because they can hold personal data. */
function attachApiCalls(world: QaWorld): void {
  const own = [env.baseUrl, env.apiBaseUrl].map((url) => new URL(url).origin);
  const fromPage = world.hasPage ? world.traffic.soFar() : [];
  const calls = [
    ...fromPage.map((call) => ({ ...call, by: 'page' })),
    ...world.api.results.map((call) => ({ ...call, by: 'test' })),
  ]
    .map(({ by, method, status, durationMs, url }) => ({ by, method, status, durationMs, url: new URL(url) }))
    .filter((call) => own.includes(call.url.origin))
    .map((call) => ({ ...call, url: `${call.url.origin}${call.url.pathname}` }));
  if (calls.length) world.attach(JSON.stringify(calls), 'application/vnd.qa.api-calls+json');
}

AfterAll(async () => {
  await browser?.close();
  // Cucumber reports success when a tag or path matches nothing. That must not pass for a green run.
  if (started === 0 && !process.env.CUCUMBER_WORKER_ID) throw new Error('No scenarios ran. Check the tags, the profile and the paths.');
});
