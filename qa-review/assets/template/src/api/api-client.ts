import type { APIRequestContext } from '@playwright/test';
import { env } from '../config/env';

export type HttpMethod = 'GET' | 'HEAD' | 'OPTIONS' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiResult {
  method: HttpMethod;
  url: string;
  status: number;
  headers: Record<string, string>;
  durationMs: number;
  text: string;
  /** Parsed body, or undefined when the body is not JSON. */
  json: unknown;
}

export interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string>;
  params?: Record<string, string | number | boolean>;
}

const READ_ONLY = new Set<HttpMethod>(['GET', 'HEAD', 'OPTIONS']);
const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|session/i;
const MAX_EVIDENCE = 2_000;

/** Masks secrets, because evidence ends up in a report that people share. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, SECRET_KEY.test(key) ? '[redacted]' : redact(v)]),
    );
  }
  return value;
}

/** Sends requests and records each one as evidence. Endpoint-specific clients should wrap this class. */
export class ApiClient {
  readonly results: ApiResult[] = [];

  constructor(
    private readonly request: APIRequestContext,
    private readonly record: (evidence: string) => void,
  ) {}

  async send(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<ApiResult> {
    if (!READ_ONLY.has(method) && !env.allowWrites) {
      throw new Error(`${method} ${path} refused: set ALLOW_WRITES=true only where you may change data.`);
    }
    const started = performance.now();
    const response = await this.request.fetch(path, {
      method,
      data: options.body,
      headers: options.headers,
      params: options.params,
    });
    const text = await response.text();
    const durationMs = Math.round(performance.now() - started);

    const result: ApiResult = {
      method,
      url: response.url(),
      status: response.status(),
      headers: response.headers(),
      durationMs,
      text,
      json: parseJson(text),
    };
    this.results.push(result);
    this.record(describe(result, options.body));
    return result;
  }

  get(path: string, options?: RequestOptions): Promise<ApiResult> {
    return this.send('GET', path, options);
  }

  post(path: string, body: unknown, options?: RequestOptions): Promise<ApiResult> {
    return this.send('POST', path, { ...options, body });
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function describe(result: ApiResult, body: unknown): string {
  const shown = result.json === undefined ? result.text : JSON.stringify(redact(result.json), null, 2);
  return [
    `${result.method} ${result.url}`,
    body === undefined ? '' : `Request body: ${JSON.stringify(redact(body))}`,
    `Response: ${result.status} in ${result.durationMs} ms (${result.headers['content-type'] ?? 'no content-type'})`,
    shown.length > MAX_EVIDENCE ? `${shown.slice(0, MAX_EVIDENCE)}\n[cut at ${MAX_EVIDENCE} characters]` : shown,
  ]
    .filter(Boolean)
    .join('\n');
}
