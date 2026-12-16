import { existsSync } from 'node:fs';

// TEST_ENV=uat reads .env.uat. A wrong name must fail, or tests could run against the wrong system.
const testEnv = process.env.TEST_ENV?.trim();
const envFile = testEnv ? `.env.${testEnv}` : '.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);
else if (testEnv) throw new Error(`TEST_ENV is "${testEnv}", but ${envFile} does not exist.`);

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set in ${envFile}. See .env.example.`);
  return value;
}

export type BrowserName = 'chromium' | 'firefox' | 'webkit';

const baseUrl = required('BASE_URL');

export const env = {
  name: testEnv ?? 'default',
  /** Production runs only scenarios tagged @prodsafe. */
  isProduction: /^prod/i.test(testEnv ?? ''),
  baseUrl,
  apiBaseUrl: process.env.API_BASE_URL?.trim() || baseUrl,
  storageState: process.env.STORAGE_STATE?.trim() || undefined,
  username: process.env.APP_USERNAME?.trim() ?? '',
  password: process.env.APP_PASSWORD ?? '',
  otp: process.env.APP_OTP?.trim() || undefined,
  apiToken: process.env.API_TOKEN?.trim() || undefined,
  browser: (process.env.BROWSER?.trim() || 'chromium') as BrowserName,
  headless: process.env.HEADLESS !== 'false',
  timeoutMs: Number(process.env.TIMEOUT_MS || 10_000),
  allowWrites: process.env.ALLOW_WRITES === 'true',
};
