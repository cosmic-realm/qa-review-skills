import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { env } from '../config/env';
import { signIn, type SignIn } from './sign-in';

const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const SESSION_FILE = join('.auth', `${env.name}.json`);

let pending: Promise<void> | undefined;

/** Signs in once and reuses the saved session, because signing in for every scenario is slow and can lock accounts. */
export async function savedSession(browser: Browser): Promise<string | undefined> {
  if (env.storageState) return env.storageState;
  if (!signIn) return undefined;
  const fresh = existsSync(SESSION_FILE) && Date.now() - statSync(SESSION_FILE).mtimeMs < MAX_AGE_MS;
  if (!fresh) {
    pending ??= createSession(browser, signIn).finally(() => {
      pending = undefined;
    });
    await pending;
  }
  return SESSION_FILE;
}

/** Call this after a scenario signs out, because the server may have ended the saved session. */
export function forgetSession(): void {
  rmSync(SESSION_FILE, { force: true });
}

async function createSession(browser: Browser, login: SignIn): Promise<void> {
  mkdirSync('.auth', { recursive: true });
  const context = await browser.newContext({ baseURL: env.baseUrl });
  context.setDefaultTimeout(env.timeoutMs);
  try {
    await login(await context.newPage());
    await context.storageState({ path: SESSION_FILE });
  } finally {
    await context.close();
  }
}
