import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** Shared behaviour. Each real page gets its own class, which owns that page's locators and actions. */
export class BasePage {
  constructor(protected readonly page: Page) {}

  async open(path: string): Promise<void> {
    await this.page.goto(path, { waitUntil: 'load' });
  }

  /** Serious and critical WCAG A/AA problems, one line each. */
  async accessibilityViolations(): Promise<string[]> {
    const { violations } = await new AxeBuilder({ page: this.page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    return violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help} (${v.nodes.length}x, e.g. ${v.nodes[0]?.target.join(' ')})`);
  }
}
