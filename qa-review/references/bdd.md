# BDD with Cucumber, Playwright and TypeScript

## Where things go

```
features/web, features/api     behaviour, in business language
src/steps/<web|api>            one file per topic: <topic>.steps.ts
src/pages                      one class per page, extending BasePage
src/api                        endpoint clients that wrap ApiClient, and schemas/
src/support                    world (state of one scenario) and hooks
```

Dependencies point one way: feature → step → page object or API client. A step never holds a selector or a URL path that belongs to a page or client. When the site changes, you then fix one file.

## Scenarios

Describe what the user wants and gets, not which controls they touch. A scenario should survive a redesign.

```gherkin
# Weak: describes clicks, and proves little
Scenario: Calendar
  Given I open the page "/"
  When I click "#day-14"
  Then I see the text "June"

# Strong: one behaviour, with a value that can be checked
@web @booking
Scenario: The quote covers every day of the rental
  Given I am renting a "City Cruiser" at $30 a day
  When I choose 14 June to 16 June
  Then the quote is $90
```

- One behaviour per scenario, with one When. Scenarios don't depend on each other or on their order.
- Give each scenario a unique name that states the rule. The report links findings to scenarios by name. The examples of an outline share its name, and the report numbers them. Put a parameter in the name when the examples matter one by one: `A "<type>" bike can be reserved`.
- Use a Scenario Outline for the same rule with different data, and a Background only for context that every scenario in the file needs.
- The technical common steps (`I send a GET request to ...`) suit API contract checks. Journeys deserve steps of their own.
- Tags: `@web` or `@api` (required: `@web` starts the browser), then `@smoke`, `@a11y` or the topic. `@mobile` opens a phone-sized browser, and `@noauth` starts signed out.

## Page objects

```ts
import type { Locator } from '@playwright/test';
import { BasePage } from './base.page';

export class CalendarPage extends BasePage {
  readonly quote: Locator = this.page.getByTestId('quote');

  async openFor(bikeId: number): Promise<void> {
    await this.open(`/bikes/${bikeId}/calendar`);
  }

  day(name: string): Locator {
    return this.page.getByRole('button', { name });
  }
}
```

Choose locators in this order: role and name, label, text, test id, and CSS only as a last resort. The first ones break only when the user would notice too. Page objects expose locators and actions; assertions stay in steps.

## Steps

```ts
Then('the quote is ${int}', async function (this: QaWorld, dollars: number) {
  await expect(new CalendarPage(this.page).quote).toHaveText(`$${dollars}`);
});
```

- Use `function`, not an arrow function, because `this` is the world.
- Use Playwright's waiting assertions (`toHaveText`, `toBeVisible`, `toHaveURL`, `expect.poll`). Never use `waitForTimeout`: it is slow when the page is fast, and fails when the page is slow.
- `expect(await locator.isVisible()).toBe(true)` checks once and doesn't wait, so it is a common cause of flaky tests.
- To catch an API call that the page makes, start `this.page.waitForResponse(...)` before the action that triggers it.
- Pass data between steps through `this.saved` or `this.response`, never through module variables, which leak between scenarios.
- `/`, `(` and `{` have a special meaning in Cucumber expressions. Escape them (`\\/`) or use a regular expression.

## Endpoint clients

```ts
export class BookingsApi {
  constructor(private readonly api: ApiClient) {}

  forBike(id: number, month: string): Promise<ApiResult> {
    return this.api.get(`/api/bikes/${id}/bookings`, { params: { month } });
  }
}
```

Send every request through `ApiClient`. It records the evidence for the report, hides secrets and refuses writes that aren't allowed.

## Before you call it done

- `npm run typecheck` and `npm run check` are clean.
- No unused pages, steps or example code remain.
- Each assertion would fail if the feature broke.
- The suite gives the same result twice in a row.
