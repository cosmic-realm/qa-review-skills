import { expect, type Page, type Response } from '@playwright/test';

export interface RecordedCall {
  method: string;
  url: string;
  status: number;
  durationMs: number;
  requestHeaders: Record<string, string>;
  json: unknown;
}

/** Records the API calls that the page itself makes, so that scenarios can check them next to what the user sees. */
export class PageTraffic {
  private readonly calls: RecordedCall[] = [];

  constructor(page: Page) {
    page.on('response', (response) => {
      if (!['xhr', 'fetch'].includes(response.request().resourceType())) return;
      // The page may close before a body arrives. The call is then left out, and callsTo reports that it is missing.
      this.add(response).catch(() => undefined);
    });
  }

  /** Waits until the page has called a URL containing this text, then returns those calls. Fails when there are none. */
  async callsTo(urlPart: string, timeout = 10_000): Promise<RecordedCall[]> {
    const matching = () => this.calls.filter((call) => call.url.includes(urlPart));
    await expect
      .poll(() => matching().length, { timeout, message: `The page never called an API containing "${urlPart}"` })
      .toBeGreaterThan(0);
    return matching();
  }

  /** Calls recorded so far, without waiting. */
  soFar(): readonly RecordedCall[] {
    return this.calls;
  }

  private async add(response: Response): Promise<void> {
    const request = response.request();
    const json: unknown = await response.json().catch(() => undefined);
    await response.finished();
    this.calls.push({
      method: request.method(),
      url: response.url(),
      status: response.status(),
      durationMs: Math.round(request.timing().responseEnd),
      requestHeaders: await request.allHeaders(),
      json,
    });
  }
}
