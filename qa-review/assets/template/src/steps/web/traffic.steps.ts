import { Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { QaWorld } from '../../support/world';

Then('the page calls the API {string} with status {int}', async function (this: QaWorld, urlPart: string, status: number) {
  const calls = await this.traffic.callsTo(urlPart);
  expect(calls.map((call) => `${call.status} ${call.method} ${call.url}`)).toEqual(
    calls.map((call) => `${status} ${call.method} ${call.url}`),
  );
});

Then('every call to {string} sends the headers {string}', async function (this: QaWorld, urlPart: string, names: string) {
  const wanted = names.split(',').map((name) => name.trim().toLowerCase());
  const calls = await this.traffic.callsTo(urlPart);
  // Only names are reported, because header values can be secrets.
  const missing = calls.flatMap((call) =>
    wanted
      .filter((name) => /^(|null|undefined)$/i.test((call.requestHeaders[name] ?? '').trim()))
      .map((name) => `${call.method} ${call.url} has no ${name}`),
  );
  expect(missing).toEqual([]);
});

Then('the API {string} answers the page within {int} ms', async function (this: QaWorld, urlPart: string, limit: number) {
  const calls = await this.traffic.callsTo(urlPart);
  expect(Math.max(...calls.map((call) => call.durationMs))).toBeLessThanOrEqual(limit);
});
