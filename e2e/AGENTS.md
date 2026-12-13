# e2e/AGENTS.md

End-to-end test suite modeled on `nexu-io/open-design/e2e/`.

## Layers

- `tests/` (Vitest): Black-box API, MCP Streamable HTTP, Netscape HTML bookmark import/export, two-way sync conflict resolution, shortlink redirect, and custom admin path tests against the real compiled `van-nav` Go binary.
- `ui/` (Playwright):
  - `playwright.config.ts`: Functional UI tests (`navigation-and-admin.test.ts`).
  - `playwright.visual.config.ts`: Multi-preset, light/dark, desktop/mobile visual audit (`visual-*.test.ts`).
  - `playwright.ext.config.ts`: Unpacked Chrome MV3 extension E2E (`extension-*.test.ts`).

## Invariants

- Every worker allocates a dynamic localhost port and a fresh temporary SQLite DB (`os.tmpdir()`).
- Tests are tagged `[P0]` (release-blocking) or `[P1]` (extended coverage).
- Never mutate `./data/nav.db` or bind fixed port `6412`.
