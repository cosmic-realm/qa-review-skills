---
tags: [skill-creator]
max_turns: 150
timeout_seconds: 3000
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

can you QA this shop for me before we launch on monday? its at http://localhost:4310 (start it with `node shop-server.mjs`, the PORT env var picks the port). its just my local copy with fake data so submit whatever you like. pretend you cant see the server code, i want a black box test. find the rest apis it uses and test those too, not only the pages. i want a proper playwright + cucumber bdd project in typescript that i can keep, and a professional report in html that i can show my boss

Input files: shop-server.mjs
