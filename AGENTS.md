# Directory Guide (`AGENTS.md`)

Single source of truth for agents and engineers working on **Van Nav v3.0**.

## Architecture Boundaries

- **Go Backend (`/`, `database/`, `service/`, `handler/`, `mcp/`, `middleware/`, `types/`, `utils/`)**:
  - Single-binary HTTP server (`go:embed public`) serving SPA assets, REST API (`/api/*`), shortlink redirects (`/s/:slug`), and native MCP Server (`/mcp` Streamable HTTP & `--mcp-stdio`).
  - Supports **SQLite** (default, pure-Go `modernc.org/sqlite`) and **MySQL / MariaDB** (`go-sql-driver/mysql`) via `--db-driver` / `--db-dsn` or `VAN_NAV_DB_DRIVER` / `VAN_NAV_DB_DSN`.
- **Shared Contracts (`packages/contracts`)**:
  - Pure TypeScript domain models, category tree builder, Netscape HTML bookmark parser/exporter, three-way bookmark sync planner, and typed HTTP client. Zero browser or React dependencies.
- **Design System Catalog (`design-systems/`)**:
  - Portable design-system presets (`studio`, `editorial`, `glass`, `terminal`). Each folder contains `manifest.json`, `DESIGN.md`, and `tokens.css` defining canonical semantic CSS variables (`--vn-*`) for both light and dark modes.
- **Shared UI Primitives (`packages/ui`)**:
  - Token-driven React + Radix UI primitives styled exclusively with semantic tokens (zero hardcoded colors, enforced by `scripts/guard.ts`).
- **Web App (`apps/web`)**:
  - React 19 + Vite 6 + Tailwind v4 SPA covering the public navigation hub and the admin console. Builds directly into `public/` for `go:embed`.
- **Cross-Browser Extension (`apps/extension`)**:
  - WXT-based WebExtension targeting Chrome/Edge/Brave/Arc (MV3), Firefox (MV3 Gecko), and Safari (Web Extension wrapper). Shares `@van-nav/contracts` with the web app.
- **E2E Suite (`e2e/`)**:
  - Isolated Vitest API/MCP/sync suites and Playwright UI, visual regression, and browser extension suites. Each worker launches a real `van-nav` binary against its own temporary SQLite DB and dynamic port.

## Core Commands

```bash
pnpm install              # Install all workspace packages
pnpm guard                # Static architecture & design-token guard
pnpm typecheck            # Typecheck every workspace package
pnpm test:unit            # Run contracts & web unit tests
pnpm build                # Build contracts, ui, and web into public/
pnpm build:ext            # Build Chrome + Firefox (+ Safari project) extensions
go test -v -race ./...    # Run Go backend tests
pnpm test:e2e:p0          # Run P0 Vitest API/MCP/Sync E2E against real binary
pnpm test:e2e:ui:p0       # Run P0 Playwright UI E2E
```

## Non-Negotiable Rules

1. **No hardcoded colors** in `apps/web/src`, `packages/ui/src`, or `apps/extension`: always reference semantic tokens (`var(--vn-*)` or Tailwind token utilities). Verified by `pnpm guard`.
2. **Backward compatibility**: existing v1/v2 SQLite `nav.db` files must auto-migrate without data loss, and existing `/api/*` payloads keep `catelog` string compatibility alongside v3 nested `catelogId` and `tags`.
3. **Hermetic tests**: E2E tests must never bind fixed ports or mutate `./data/nav.db`.
