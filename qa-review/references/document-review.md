# Document review

- [Requirements, user stories and tickets](#requirements-user-stories-and-tickets)
- [Test cases and test plans](#test-cases-and-test-plans)
- [Code changes](#code-changes)

## Requirements, user stories and tickets

The question is: could two people build different things from this, and both claim that it is right?

| Look for | Example |
|---|---|
| Words nobody can test | "fast", "user-friendly", "appropriate", "etc." |
| Contradictions | One line allows 10 photos, another 12. Compare every number and rule with every other |
| Missing unhappy paths | Wrong input, no results, no connection, expired session, no permission |
| Missing limits | Lengths, sizes, counts, time-outs. Is "more than 3" the third or the fourth? |
| Missing states | First use, empty, loading, partly done, cancelled |
| Unclear actor or time | Who may do it? When does the clock start? In which time zone? |
| Security and privacy | Messages that reveal whether an account exists, personal data without a retention rule |
| Hidden dependencies | Another team, an email service, a data migration |

In a document, severity is the cost of building it as written: **high** for a contradiction or a gap that would cause wrong behaviour or a security problem, **medium** for one that would cause rework, **low** for unclear wording. Keep **critical** for certain harm, such as lost money or exposed data. Rate test cases the same way: a test that would approve a bug is high.

Pass and Fail read oddly for a document, so set the label too:

| `verdict.label` | `verdict.status` |
|---|---|
| Ready | `pass` |
| Ready with changes | `pass-with-issues` |
| Not ready for development | `fail` |

When two rules contradict each other, you can still write tests for the cases on which both agree. Leave the rest as an open question.

## Test cases and test plans

First list the rules in the requirement, then map each test case to a rule. Put that map in `coverage`: the gaps are usually the most valuable finding.

| Look for | Why it matters |
|---|---|
| A rule without a test | Unproven behaviour |
| Only happy paths | Most defects are in errors and limits |
| Expected results such as "works correctly" | Two testers would judge it differently |
| An expected result that contradicts the requirement | The test would approve a bug |
| Missing preconditions or test data | Nobody else can run it |
| Several checks in one case | After the first failure, the rest is unknown |
| Duplicates, or cases that need to run in order | Wasted time, and failures that cascade |

Write out the missing cases in full in `testCases` instead of only naming the gap.

## Code changes

Read the whole change, and the code around it if you can, before judging any line. Then ask:

- **What can go wrong?** Follow each input through the change: null, empty, zero, negative, very large, wrong type, duplicate, two requests at once.
- **What used to work?** Changed defaults, renamed fields, removed checks, changed error codes, callers that weren't updated.
- **What happens on failure?** Swallowed errors, a half-finished write, missing clean-up, a missing `await`.
- **Is it exposed?** Missing permission checks, unvalidated input in SQL, HTML or a path, secrets in logs.
- **Is money or time involved?** Rounding, floating point, time zones, limits that are off by one.
- **Do the tests prove it?** Would a test fail if the change were reverted? Are the new branches and error paths tested?

If the changed code can run on its own, run it with stand-ins for its database and services, in a temporary folder. The values it really produces are far better evidence than reasoning about them.

Also check that the diff is complete (compare the line counts in each `@@` header with the lines you have), and what happens to data that was saved before the change.

Give each finding a file and line, an input that triggers it, and the wrong result that follows. If no input can trigger it, it isn't a bug. Leave style to the linter.

List the new or changed behaviours in `coverage`. Count only tests that are part of the change. Write the missing tests in the project's own framework, save them with any corrected code beside the report, and list them under `files`.

Use these labels: "OK to merge" (`pass`), "Merge after fixes" (`pass-with-issues`), "Do not merge" (`fail`).
