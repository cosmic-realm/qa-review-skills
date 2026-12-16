# Containerized test runners

Read this reference when a user asks to run an existing browser/API test suite in Docker or CI containers.

## Build the runner

- Read the package lock and use the exact installed Playwright version for the official Playwright image. The image includes browser binaries and OS dependencies; the project still needs its own npm dependencies installed. See the [Playwright Docker guide](https://playwright.dev/docs/docker).
- Keep the image reproducible: pin the image tag, use npm ci, and do not install a second unpinned Playwright/browser version at runtime.
- Add a .dockerignore that excludes .env* files, saved auth state, node_modules, reports, caches, and local scratch data. Preserve test fixtures and any assets the report formatter needs.
- Do not copy credentials or storage-state files into image layers. Inject the selected non-production environment file at container runtime with Compose env_file or an equivalent secret mechanism.
- Default the container to headless, read-only smoke tests against a named test environment. Do not default to production or a mutating full suite.
- Persist reports only when needed. Keep raw screenshots and traces out of shared artifacts unless their contents, access, and retention are appropriate.
- For Chromium, use an init process and adequate shared memory (the Playwright documentation recommends --ipc=host). Run browsers only against trusted targets.

## Validate and run

1. Check that the Compose file resolves without printing environment values: docker compose config --quiet.
2. Build the pinned image.
3. Run a dry run or step-definition check in the container.
4. Run the authenticated smoke suite only when its runtime secrets and test environment are configured.
5. State clearly whether the real browser suite ran, was skipped, or could not start because Docker or the target was unavailable.

A container does not make a test safe by itself. Apply the same environment, write-safety, and load-test authorization rules used for host execution.