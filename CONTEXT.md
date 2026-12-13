# Van Nav Domain Glossary (`CONTEXT.md`)

Canonical domain language used across Go backend, TypeScript contracts, Web UI, Browser Extension, MCP Server, and E2E tests.

## Core Entities

- **Tool (Bookmark)**: A single navigation entry with primary `url`, optional `internalUrl`, `catelog`/`catelogId`, multi-value `tags`, optional `shortCode`, `openMode` (`default` | `blank` | `self` | `iframe`), and stable `syncUuid` + monotonic `revision`.
- **Catelog (Category)**: A hierarchical folder node (`parentId` nullable/0 for root) forming the category tree. Historically spelled `catelog` in DB/API for backward compatibility; UI displays "分类 / Category".
- **Tag**: A free-form cross-cutting label attached to one or more Tools (`nav_tool_tag`), enabling multi-dimensional filtering without duplicating entries.
- **Shortlink**: A vanity redirect `/s/:shortCode` resolving to a Tool's primary URL (or internal URL if requested via `?mode=internal`).
- **Admin Path**: The configurable SPA route prefix for the admin console (default `/admin`; customizable e.g. `/manage-x9k2` via `setting.adminPath` or `--admin-path`).
- **Design System Preset**: A bundled visual theme under `design-systems/<id>/` (`manifest.json` + `DESIGN.md` + `tokens.css`) selected by `setting.themePreset` and applied via `data-preset` + `data-theme` attributes on `<html>`.
- **Sync Revision & Tombstone**: A monotonically increasing server counter (`nav_meta.sync_revision`) incremented on every Tool or Catelog mutation; deletions record a `nav_sync_tombstone` row so browser extensions can perform three-way incremental sync without resurrecting deleted bookmarks.
- **Conflict Policy**: Strategy applied when both browser and server modify the same `syncUuid` since `baseRevision`: `newest_wins` (default), `server_wins`, `client_wins`, or `merge`.
