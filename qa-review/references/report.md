# The report

`findings.json` holds your judgement. The builder adds the numbers, test results, screenshots and API list from the result files, and writes one file: `report.html`.

## What senior testers put in front of a decision maker

A test report exists so that someone can decide. The order follows from that, and the builder keeps to it:

1. **The decision**, in words that anyone understands, with one sentence of reason.
2. **What to fix first.** Every open critical and high problem by name, not only a count.
3. **Results against release criteria**: target, actual, met or not met. Use the criteria that the user agreed before testing. Without them the report shows common ones and says so.
4. **Risks that remain**: what could still go wrong after the fixes, or was never tested, how likely and how bad it is, and what reduces it.
5. **What happens next**, with owners and dates when they are known. Never invent a name or a date: leave it out and the report says "Not assigned".
6. **Sign-off**, when the user's process has one. Give the roles and leave the rest empty.

Details (steps, proof, scope, changes from the plan) come after, for those who need them. This matches the test completion report of ISO/IEC/IEEE 29119-3: testing performed, deviations from the plan, completion evaluation, and what blocked progress.

## findings.json

```json
{
  "title": "City Bikes: web and API review",
  "target": "https://staging.example.com",
  "summary": "Two or three sentences for someone who reads nothing else: what state it is in, and what hurts users most.",
  "verdict": { "status": "fail", "reason": "Weekend rentals can be booked twice." },
  "environment": { "Browser": "Chromium, desktop and 390 px", "Data": "Staging, no changes made" },
  "scope": {
    "reviewed": ["Bike list, calendar and booking pages", "Bikes and bookings APIs, read only"],
    "notReviewed": ["Payment: it needs a test account"]
  },
  "findings": [
    {
      "id": "F-01",
      "title": "The calendar offers days that are already booked",
      "severity": "critical",
      "area": "Booking",
      "location": "/bikes/{id}/calendar",
      "impact": "Two customers can book the same bike and one is turned away.",
      "steps": ["Open /bikes/7/calendar", "Look at 14 June, which GET /api/bikes/7/bookings lists as booked"],
      "expected": "14 June is disabled",
      "actual": "14 June can be selected",
      "evidence": "API: {\"date\":\"2026-06-14\",\"status\":\"booked\"}\nPage: button \"14 June\" is enabled",
      "recommendation": "Disable every day that the bookings API lists as booked.",
      "scenario": "Booked days cannot be selected",
      "screenshot": "discovery/screens/02.png"
    }
  ],
  "coverage": [
    { "item": "Calendar availability", "status": "covered", "by": ["Booked days cannot be selected"] },
    { "item": "Payment", "status": "not-covered", "gap": "No payment test account" }
  ],
  "testIssues": [],
  "openQuestions": ["May a customer change a booking after paying?"],
  "testCases": [
    {
      "id": "TC-01",
      "title": "A cancelled day can be booked again",
      "covers": "Calendar availability",
      "precondition": "Bike 7 is booked on 14 June",
      "steps": ["Cancel the booking", "Open /bikes/7/calendar"],
      "data": "Any customer account",
      "expected": "14 June can be selected"
    }
  ],
  "files": [{ "path": "suggested-tests/calendar.feature", "about": "Scenarios for the calendar" }],
  "exitCriteria": [
    { "criterion": "No critical problem is open", "target": "0", "actual": "1", "met": false }
  ],
  "risks": [
    { "risk": "Payment may fail. It was not tested.", "likelihood": "medium", "impact": "high", "mitigation": "Test it with a test account before release" }
  ],
  "deviations": ["Payment was planned but not tested: there was no test account"],
  "nextSteps": [
    { "action": "Fix F-01", "owner": "Booking team", "due": "18 June" },
    { "action": "Provide a payment test account" }
  ],
  "signOff": [{ "role": "Product owner" }, { "role": "QA" }]
}
```

| Field | Notes |
|---|---|
| `verdict.status` | `pass`, `pass-with-issues`, `fail`, or `blocked` when you couldn't test enough to judge |
| `verdict.label` | Optional. Replaces the decision shown ("Do not release"), for example "Not ready for development". Four words at most, because it is the headline |
| `findings[]` | Required: `id`, `title`, `severity`, `location`, `expected`, `actual`, `evidence`, `recommendation`. Optional: `area`, `impact`, `steps`, `scenario`, `screenshot` |
| `scenario` | The exact name of the failing scenario, or a list of names when one cause fails several. Every failed scenario must be named by a finding or in `testIssues` |
| `screenshot` | Path relative to `findings.json`. The HTML report embeds it |
| `coverage[]` | `status` is `covered`, `partial` or `not-covered` |
| `testIssues[]` | `{ "scenario", "reason" }` for a failure that is the fault of the test or environment, not the product |
| `openQuestions[]` | Decisions that only the user or product owner can make. Shown before the findings |
| `testCases[]` | Test cases that you propose: `id`, `title`, `steps`, `expected`, and optionally `covers`, `precondition`, `data` |
| `exitCriteria[]` | `criterion`, `target`, `actual`, `met`. Only criteria that were really agreed. Leave out `met` when it wasn't checked |
| `risks[]` | `risk`, `likelihood` and `impact` (`low`, `medium` or `high`), and optionally `mitigation` and `owner` |
| `nextSteps[]` | A sentence, or `action` with `owner` and `due` |
| `deviations[]`, `entryCriteria[]` | What changed from the plan, and what had to be ready before testing |
| `signOff[]` | `role`, and `name`, `decision` and `date` when known |
| `preparedBy` | Only when the user gives a name |
| `files[]` | Other files delivered with the report. Paths are relative to `findings.json`. The report shows Markdown, code and pictures inside itself, under Documents |

Leave out the fields that you don't need.

Line breaks (`\n`) are kept, but all text is shown as plain text, so Markdown and HTML tags in it are not formatted. Finding IDs and web addresses become links. Use the same `area` for related findings, because the summary groups by it. One name covers all examples of an outline that share it.

## Severity

| Level | Means |
|---|---|
| `critical` | Wrong money, lost data, a security hole, or the main journey is blocked with no way round |
| `high` | An important feature gives wrong results or fails for many users |
| `medium` | A feature is impaired, but there is a way round or few users are affected |
| `low` | Small effect: cosmetic, wording, a rare case, a rounding error of a cent that doesn't add up |
| `info` | Worth knowing, and nothing is broken |

Give `fail` when a critical finding is open, or a high one that you wouldn't release with.

## Writing

- Title: say what is wrong, and where. "The calendar offers days that are already booked", not "Calendar issue".
- Steps: someone who has never seen the product can follow them, with exact data.
- Expected: say where the expectation comes from if it isn't obvious (a requirement, the HTTP standard, the product's own text).
- Evidence: the real output, trimmed to what matters. Remove personal data and tokens, because reports get shared. Check screenshots for the same.
- Recommendation: the outcome needed. Suggest a cause only if you have seen it.
