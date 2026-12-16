import type { Page } from '@playwright/test';

/**
 * How to sign in to the product, or undefined when it has no login.
 * Scenarios then start signed in, except those tagged @noauth.
 *
 * Example:
 *   export const signIn: SignIn | undefined = async (page) => {
 *     const login = new LoginPage(page);
 *     await login.open();
 *     await login.signIn(env.username, env.password);
 *     if (env.otp) await login.enterCode(env.otp);
 *     await expect(page).toHaveURL(/dashboard/); // wait until signed in, or an empty session is saved
 *   };
 */
export type SignIn = (page: Page) => Promise<void>;

export const signIn: SignIn | undefined = undefined;
