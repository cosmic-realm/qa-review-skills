import { Then, When } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { HttpMethod } from '../../api/api-client';
import { schemaErrors } from '../../api/schema-validator';
import type { QaWorld } from '../../support/world';

When('I send a {word} request to {string}', async function (this: QaWorld, method: string, path: string) {
  this.response = await this.api.send(method.toUpperCase() as HttpMethod, path);
});

When(
  'I send a {word} request to {string} with body:',
  async function (this: QaWorld, method: string, path: string, body: string) {
    this.response = await this.api.send(method.toUpperCase() as HttpMethod, path, { body: JSON.parse(body) });
  },
);

Then('the response status is {int}', function (this: QaWorld, status: number) {
  expect(this.response.status, `${this.response.method} ${this.response.url}`).toBe(status);
});

Then('the response matches the {string} schema', function (this: QaWorld, name: string) {
  expect(schemaErrors(name, this.response.json)).toEqual([]);
});

Then('the response field {string} is {string}', function (this: QaWorld, path: string, expected: string) {
  expect(String(readField(this.response.json, path))).toBe(expected);
});

Then('the response arrives within {int} ms', function (this: QaWorld, limit: number) {
  expect(this.response.durationMs).toBeLessThanOrEqual(limit);
});

/** Reads a dotted path such as "items.0.price". */
function readField(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], source);
}
