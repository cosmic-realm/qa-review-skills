import { After, AfterAll, Before, BeforeAll, setDefaultTimeout, Status } from '@cucumber/cucumber';
import { chromium, firefox, request, webkit, type Browser } from '@playwright/test';
import { ApiClient } from '../api/api-client';
import { env } from '../config/env';
import type { QaWorld } from './world';

// Cucumber's limit must be longer than Playwright's, or its vague timeout hides Playwright's useful one.
setDefaultTimeout(env.timeoutMs * 3);

let browser: Browser | undefined;

async function getBrowser(): Promise<Browser> {
  browser ??= await { chromium, firefox, webkit }[env.browser].launch({ headless: env.headless });
  return browser;
}

BeforeAll(() => {
  if (env.allowWrites) console.log(`ALLOW_WRITES is on: tests may change data at ${env.apiBaseUrl}`);
});

Before(async function (this: QaWorld) {
  this.requestContext = await request.newContext({
    baseURL: env.apiBaseUrl,
    timeout: env.timeoutMs,
    extraHTTPHeaders: env.apiToken ? { Authorization: `Bearer ${env.apiToken}` } : {},
  });
  this.api = new ApiClient(this.requestContext, (text) => this.attach(text, 'text/plain'));
});

Before({ tags: '@web' }, async function (this: QaWorld) {
  this.context = await (await getBrowser()).newContext({ baseURL: env.baseUrl });
  this.context.setDefaultTimeout(env.timeoutMs);
  this.page = await this.context.newPage();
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
  } finally {
    await this.context?.close();
    await this.requestContext?.dispose();
  }
});

AfterAll(async () => {
  await browser?.close();
});
