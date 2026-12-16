import { setWorldConstructor, World } from '@cucumber/cucumber';
import type { APIRequestContext, BrowserContext, Page } from '@playwright/test';
import type { ApiClient, ApiResult } from '../api/api-client';
import type { PageTraffic } from '../api/page-traffic';

/** State for one scenario. Cucumber builds a new one each time, so scenarios cannot leak into each other. */
export class QaWorld extends World {
  context?: BrowserContext;
  requestContext?: APIRequestContext;
  readonly consoleErrors: string[] = [];
  readonly failedRequests: string[] = [];
  /** Values that one step saves for a later step, such as a created id. */
  readonly saved = new Map<string, unknown>();

  private currentPage?: Page;
  private recorder?: PageTraffic;
  private client?: ApiClient;
  private result?: ApiResult;

  get hasPage(): boolean {
    return this.currentPage !== undefined;
  }
  get page(): Page {
    if (!this.currentPage) throw new Error('No browser page. Tag the scenario with @web.');
    return this.currentPage;
  }
  set page(page: Page) {
    this.currentPage = page;
  }

  /** API calls made by the page. */
  get traffic(): PageTraffic {
    if (!this.recorder) throw new Error('No page traffic. Tag the scenario with @web.');
    return this.recorder;
  }
  set traffic(recorder: PageTraffic) {
    this.recorder = recorder;
  }

  get api(): ApiClient {
    if (!this.client) throw new Error('The API client is not ready.');
    return this.client;
  }
  set api(client: ApiClient) {
    this.client = client;
  }

  get response(): ApiResult {
    if (!this.result) throw new Error('No API response yet. Send a request in an earlier step.');
    return this.result;
  }
  set response(result: ApiResult) {
    this.result = result;
  }
}

setWorldConstructor(QaWorld);
