import { Given, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { BasePage } from '../../pages/base.page';
import type { QaWorld } from '../../support/world';

Given('I open the page {string}', async function (this: QaWorld, path: string) {
  await new BasePage(this.page).open(path);
});

Then('the page title contains {string}', async function (this: QaWorld, title: string) {
  await expect.poll(() => this.page.title()).toContain(title);
});

Then('I see the heading {string}', async function (this: QaWorld, name: string) {
  await expect(this.page.getByRole('heading', { name }).first()).toBeVisible();
});

Then('I see the text {string}', async function (this: QaWorld, text: string) {
  await expect(this.page.getByText(text).first()).toBeVisible();
});

Then('the page fits a screen of {int} by {int}', async function (this: QaWorld, width: number, height: number) {
  await this.page.setViewportSize({ width, height });
  await expect
    .poll(() => this.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), {
      message: `Pixels that stick out sideways at ${width} px`,
    })
    .toBeLessThanOrEqual(0);
});

Then('the page has no serious accessibility violations', async function (this: QaWorld) {
  expect(await new BasePage(this.page).accessibilityViolations()).toEqual([]);
});

Then('the page loads without console errors', async function (this: QaWorld) {
  // Late requests can still log errors. A page that keeps polling never goes idle, so stop waiting after 5 s.
  await this.page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
  expect(this.consoleErrors).toEqual([]);
});
