import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env and fill it in.`);
  return value;
}

export type BrowserName = 'chromium' | 'firefox' | 'webkit';

const baseUrl = required('BASE_URL');

export const env = {
  baseUrl,
  apiBaseUrl: process.env.API_BASE_URL?.trim() || baseUrl,
  apiToken: process.env.API_TOKEN?.trim() || undefined,
  browser: (process.env.BROWSER?.trim() || 'chromium') as BrowserName,
  headless: process.env.HEADLESS !== 'false',
  timeoutMs: Number(process.env.TIMEOUT_MS || 10_000),
  allowWrites: process.env.ALLOW_WRITES === 'true',
};
