---
tags: [skill-creator]
max_turns: 150
timeout_seconds: 3000
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Review this story and the test cases our tester wrote, we want to start dev tomorrow. Give me a report as html that I can forward to my boss.

STORY: Password reset
As a customer I want to reset my password so I can get back into my account.
AC1. The user enters their email and gets a reset link by email quickly.
AC2. The link is valid for 24 hours.
AC3. If the email isn't registered, show "No account found with this email".
AC4. New password must be at least 8 characters and contain a number.
AC5. After 3 failed attempts the account is locked.
AC6. For security, reset links expire after 1 hour and can only be used once.
AC7. After resetting, the user is logged in and sent to the appropriate page.

TEST CASES
TC1 Reset with valid email. Steps: go to reset page, enter email, submit, open link, set password. Expected: works correctly.
TC2 Unknown email. Steps: enter nobody@test.com. Expected: error is shown.
TC3 Short password. Steps: enter "abc12" as new password. Expected: password is accepted.
TC4 Reset password with a registered email. Steps: enter registered email, submit, click link, enter new password. Expected: password is reset.
TC5 Link after 24 hours. Steps: request link, wait 25 hours, open it. Expected: link has expired.
