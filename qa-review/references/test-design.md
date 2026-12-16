# Test design: where bugs hide

Use this to choose tests, not as a list to complete. Pick what fits the product and its risks.

## Web

| Area | Try |
|---|---|
| Search and filters | Different letter case, part of a word, spaces at the ends, no results, special characters, then clearing the search. Submit with Enter too, and type quickly: a slow early answer must not replace a later one |
| Forms | Each required field empty, invalid format, longest and shortest allowed values, one past each limit, double click on submit, refresh after submit. Check that the error names the field and keeps what was typed |
| Money and totals | Decimals, several items, the same item twice, quantity 0, discounts with rounding. Calculate the expected value yourself |
| Stock and state | Items that are out of stock or limited in number, a second tab, the back button, a reload in the middle of a journey |
| Navigation | Every menu and footer link, deep links, an unknown URL |
| Access | A protected page without signing in, and after signing out |
| Failure handling | Use `page.route` to make the API return 500, time out or return an empty list. The page should say what happened instead of staying blank |
| Small screens | 390 px wide with `@mobile`: text is readable (a missing viewport tag shrinks the page), nothing cut off, no sideways scrolling, menus usable |
| Keyboard and assistive technology | Reach and use every control with Tab, Enter and Escape, with a visible focus. Automated checks find only part of the problems. For example, they accept a placeholder as a label, so look at the fields that discovery marks "no label" |
| Content | Wrong currency or date format, placeholder text, spelling, messages that don't match what happened |

## REST APIs

Start from the endpoints that discovery found. `responseShape` in `discovery.json` shows their fields.

| Area | Check |
|---|---|
| Contract | Status, content type, and a JSON schema with required fields and exact types. Validate **every** item in a list, because one bad record is easy to miss in a sample |
| Unknown and invalid ids | A missing id gives 404 and a malformed one gives 400 or 404. A 500 is a bug |
| Error bodies | No stack traces, file paths, SQL or internal host names |
| Parameters | Missing, empty, wrong type, very large page size, unknown sort field |
| Consistency | A list and its detail endpoint agree, and the page shows what the API returned |
| Validation | The server rejects what the form rejects. Checks in the browser alone can be bypassed (needs permission to write) |
| Authorisation | Without a token: 401. With another user's id: 403 or 404 (needs test accounts) |
| Methods | An unsupported method gives 405 or 404, not 500 |
| Write safety | Create, read back, update, delete, then confirm it is gone. Clean up what you created |
| Headers | `Cache-Control` on private data, and CORS that isn't open to every origin with credentials |

One response time is an observation, not a performance test. Report the number and how it was measured.

### JSON schemas

Save them as `src/api/schemas/<name>.json` and use `the response matches the "<name>" schema`. Write the schema from what the field should be, not from what came back, or the schema will bless the bug.

```json
{
  "type": "array",
  "minItems": 1,
  "items": {
    "type": "object",
    "required": ["id", "model", "gears"],
    "properties": {
      "id": { "type": "integer" },
      "model": { "type": "string", "minLength": 1 },
      "gears": { "type": "integer", "minimum": 1 }
    }
  }
}
```

## Techniques

- **Equivalence classes:** one test for each group of inputs that should behave the same.
- **Boundary values:** the limit itself, and one step on each side.
- **Decision table:** when several conditions combine, list the combinations before you choose.
- **State transitions:** list the allowed moves between states, then try one that isn't allowed.
