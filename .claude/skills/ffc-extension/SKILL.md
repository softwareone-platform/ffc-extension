---
name: ffc-extension
description: Project-specific bindings for ffc-extension (the local MPT project). Resolves concrete values the mpt-* skills reference abstractly — alias names, CSS prefix, shared wrapper paths, shared hook names, test-utils inventory, entity list, i18n namespaces, SCSS class list, project scripts. Use whenever any frontend task touches ffc-extension — in combination with mpt-frontend-standards, mpt-design-system, poc-builder, or mpt-module-testing. In another MPT project this file is replaced by that project's own project bindings skill with its own bindings.
---

# ffc-extension project bindings

The `mpt-*` skills are written to be portable across MPT frontend projects.
When they reference "the project's shared panel wrapper" or "the project's
test-utils factories", resolve those names here. In another MPT project this
file is replaced by that project's own skill, named after the repo.

## Which skills to load

| Task                                          | Load                                                         |
| --------------------------------------------- | ------------------------------------------------------------ |
| Any frontend change under `frontend/src/`     | this file, `mpt-frontend-standards`                          |
| Design-system imports or `~shared/components` | `mpt-design-system`                                          |
| A dashboard, tab, panel or chart on mocks     | `poc-builder`, `mpt-design-system`                           |
| A `*.spec.{ts,tsx}` under `frontend/src/`     | `mpt-module-testing`                                         |
| Backend tests under `backend/tests/`          | `python-testing`                                             |
| A Playwright spec under `e2e/`                | `e2e/CLAUDE.md` first; the `mpt-*` skills do not apply there |

The skills beside this file are the team's. A user-level skill of the same
name loads instead of the repo's copy.

## Where the rules live

[`docs/conventions/`](../../../docs/conventions/) is canonical and wins on
drift (index: [`docs/README.md`](../../../docs/README.md)); the user-level
`mpt-*` skills layer recipes on top, and `.github/copilot-instructions.md`
mirrors the most load-bearing rules. The chain is
[`AGENTS.md`](../../../AGENTS.md) § Precedence. Host runtime:
[`docs/architecture/mpt-host.md`](../../../docs/architecture/mpt-host.md).

## Canonical config — code is truth

| Concern       | File                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------- |
| Aliases, TS   | [`frontend/tsconfig.json`](../../../frontend/tsconfig.json)                                     |
| Jest          | [`frontend/jest.config.js`](../../../frontend/jest.config.js), `jest-coverage.config.js` for CI |
| Lint          | [`frontend/eslint.config.mjs`](../../../frontend/eslint.config.mjs)                             |
| Format        | `frontend/.prettierrc.json`, `frontend/.prettierignore`                                         |
| Bundle        | [`frontend/esbuild.config.js`](../../../frontend/esbuild.config.js) — writes `static/`          |
| Feature flags | [`frontend/src/app/featureFlags.ts`](../../../frontend/src/app/featureFlags.ts)                 |

## Path aliases

Declared in `frontend/tsconfig.json` and mirrored in `frontend/jest.config.js`
`moduleNameMapper` — the two are separate resolvers, change both. Always
import by alias, never climb `../../../`.

| Alias                          | Points at                               | Use for                                                             |
| ------------------------------ | --------------------------------------- | ------------------------------------------------------------------- |
| `~app/*`                       | `frontend/src/app/*`                    | App shell: router, layouts, feature flags                           |
| `~api/*`                       | `frontend/src/api/*`                    | Generated API types (`ffc-api-model`)                               |
| `~shared/*`                    | `frontend/src/shared/*`                 | Hooks, utils, components, providers, styles reused across features  |
| `~features/*`                  | `frontend/src/features/*`               | Cross-feature references (e.g. `~features/dashboard/paths`)         |
| `~organizations/*`             | `frontend/src/features/organizations/*` | Deep links into the organizations feature from outside it           |
| `~entitlements/*`              | `frontend/src/features/entitlements/*`  | Deep links into the entitlements feature from outside it            |
| `~i18n/*`                      | `frontend/src/i18n/*`                   | Translation resources and `sortTranslations`                        |
| `~fixes/*`                     | `frontend/src/fixes/*`                  | Local patches waiting on upstream fixes (`safe-storage`)            |
| `~test-utils`, `~test-utils/*` | `frontend/src/test-utils[/<path>]`      | Render wrappers, factories, shared jest mocks — **spec files only** |

Use the narrowest alias that fits: `~organizations/...` over
`~features/organizations/...`.

## Scripts and verification

Run from `frontend/`:

| Command                     | Does                                                                             |
| --------------------------- | -------------------------------------------------------------------------------- |
| `npm test`                  | `test:unit`, `typecheck`, `format:check`, `lint` in parallel, continues on error |
| `npm run test:unit`         | Jest                                                                             |
| `npm run test:coverage`     | Jest with coverage — what CI runs                                                |
| `npm run typecheck`         | `tsc --noEmit`                                                                   |
| `npm run lint`              | ESLint over `src/`                                                               |
| `npm run format:check`      | Prettier over `src/`; `npm run format` writes                                    |
| `npm run build`             | `tsc` then esbuild into `static/` — catches SCSS token errors tsc misses         |
| `npm run check:all`         | `lint` then `build` — what CI runs after coverage                                |
| `npm run translations:sort` | Broken: writes `en.json` onto one line — keep keys in place by hand              |
| `npm run generate:api`      | Regenerates `src/api/ffc-api-model` from the backend's OpenAPI spec              |

**The handoff chain:**

```bash
cd frontend
npm run typecheck && npm run lint && npm run format:check && npm run test:unit && npm run build
```

`node ~/.claude/verify.mjs`, where installed, runs exactly this chain.

### Checks already failing — diff, don't chase

Measured 2026-11-27 on a clean `sandbox/dashboard` (cf49b54):

| Check          | State                           |
| -------------- | ------------------------------- |
| `typecheck`    | clean                           |
| `lint`         | clean                           |
| `format:check` | clean                           |
| `test:unit`    | 139 suites, 897 tests, all pass |
| `build`        | clean                           |

### Seeing it run

The extension renders inside the MPT portal, not on a local port.
`npm run up` starts the `app`, `db` and `test_db` containers (`npm run pick`
is the interactive menu); `npm run start` rebuilds `static/` on every change
and reloads open `portal.s1.show` tabs in Chrome and Brave. The Playwright suite in `e2e/` drives
a deployed environment — `e2e/CLAUDE.md` has its rules and `ENVIRONMENT`.

A local build is its own portal menu item, `FinOps for Cloud (<ui_plugs_prefix>)`
(`meta.yaml`), under its own extension id. A throwaway spec in `e2e/tests`
opens the menu with `Header.navigationMenuBtn` and clicks that item —
`Header.openFinOpsForCloud()` clicks the deployed extension — then takes the
iframe whose `src` holds the local id. `npm run build` is enough, no watcher.
The plug lands on Organizations (Entitlements for an affiliate): click
`FFC Adoption` in the frame's `navigation__header-bar__list` before waiting for
anything on the dashboard.

## Repo layout

- `frontend/` — React + TypeScript extension UI, bundled with esbuild.
- `backend/` — Python backend (FastAPI, SQLAlchemy, Alembic); `cd backend && uv run pytest`.
- `e2e/` — Playwright suite against deployed environments, its own `package.json`.
- `static/` — esbuild output.
- `docs/` — conventions, architecture, dev setup (`docs/dev/devcontainer.md`).

## Shared wrappers (`~shared/components/*`)

| Area                       | Import from                                                                               | Public exports                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Panel + KpiTile            | `~shared/components/panel`                                                                | `Panel`, `PanelProps`, `KpiTile`, `KpiTileProps`                                                            |
| Charts                     | `~shared/components/charts`                                                               | `XyChart`, `DonutChart`, `ChartLegend`, `CHART_COLORS`, `PROVIDER_COLORS`, `createChartRoot`, `XySeriesDef` |
| Page shell                 | `~shared/components/page-shell`                                                           | `PageShell` and its prop types                                                                              |
| Modal                      | `~shared/components/modal/Modal`                                                          | `Modal`; cancel action from `~shared/components/modal/ModalCancelButton`                                    |
| Grid cells                 | `~shared/components/grid/*`                                                               | `GridCellCurrency`, `GridCellDate`, `GridCellDynamicActions`                                                |
| Wizard, form               | `~shared/components/wizard/WizardStep`, `~shared/components/form/ControlledInput`         | `WizardStep`, `ControlledInput`                                                                             |
| Entity events / timestamps | `~shared/components/events/EntityEvents`, `~shared/components/timestamps/EventTimestamps` | `EntityEvents`, `EventTimestamps`                                                                           |
| CardSection                | `~shared/components/CardSection`                                                          | `CardSection` (layout wrapper around DS Card)                                                               |
| EntityProperties           | `~shared/components/EntityProperties`                                                     | `EntityProperties` (two-column property list)                                                               |
| InlineTag                  | `~shared/components/InlineTag`                                                            | `InlineTag` (italic "· note" after a label, e.g. the mock marker; styled by `.ffc-inline-tag`)              |

Browse `frontend/src/shared/components/` for the rest (`error`,
`entity-status-chip`, `custom-icons`, `RouteGuard`, `SelectAffiliateList`).
The chart palette module is `~shared/components/charts/chartTheme`; the
dashboard's own series colours are `features/dashboard/chartColors.ts`.

## CSS prefix

Shared presentation classes use `.ffc-*`, defined in
[`frontend/src/shared/styles/_components.scss`](../../../frontend/src/shared/styles/_components.scss)
— read it for modifiers. Per-component styling stays in CSS Modules
(`<Component>.module.scss`).

- **Layout:** `.ffc-workspace`, `.ffc-tab-stack`, `.ffc-panel-grid`, `.ffc-panel` (`--full`, `--span-3`, `--span-4`, `--span-5`, `--span-7`, `--fill` — last child takes the leftover height), `.ffc-panel-link`, `.ffc-empty-panel`
- **KPI:** `.ffc-kpi-row` (`--four`, `--quad`, `--column`), `.ffc-kpi` — a card in the headline strip, a flat figure inside `.ffc-panel-grid`; `.ffc-stat-list` — figures as label / number / note rows (`dashboard/components/StatList`), for a panel too narrow for tiles
- **Charts:** `.ffc-chart-split` (`--triple`, `--kpi-column`), `.ffc-legend` (`--horizontal`), `.ffc-funnel`
- **Filters:** `.ffc-filter-bar`, `.ffc-multiselect`, `.ffc-checkbox-group`, `.ffc-select-option`, `.ffc-date-range-picker`, `.ffc-filter-bar__action`, `.ffc-filter-details` (`--wide`), `.ffc-picked-filters`
- **Text:** `.ffc-inline-tag`

## Shared hooks (`~shared/hooks/*`)

| Hook                            | Purpose                                                      |
| ------------------------------- | ------------------------------------------------------------ |
| `useFixedT(prefix)`             | i18n wrapper around `useTranslation` with a fixed key prefix |
| `useFormatDate()`               | Locale-aware date formatter for grid cells                   |
| `useModalToggle({ onSuccess })` | In-app modal open/close state with a success callback        |
| `useReactQueryRqlGrid`          | Grid state to an RQL list query                              |
| `useNotifyParentChildModal()`   | Tells the host when an in-app modal opens                    |

Browse `frontend/src/shared/hooks/` for the rest (`useUserRole`,
`useActionsByRole`, `useErrorDetails`, `useFormatTime`, …).

## Shared utils (`~shared/utils/*`)

| Util                                           | Purpose                                                         |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `mockResponse(data, delayMs?)`                 | Axios-shaped mock response — the swap seam for real `http<T>()` |
| `mapAxiosResponseDataList` (`ListResponse<T>`) | Shared list-response envelope type (`items?: T[]`)              |
| `rqlHelper` (`getCustomQueryString`)           | Builds RQL query strings for grid list endpoints                |
| `DateUtils`, `NumberUtils`, `PropertiesUtils`  | Locale-aware primitives for cells and summaries                 |
| `lazyComponent`                                | `React.lazy` helper with dynamic-import handling                |

## Test-utils inventory (`~test-utils/*`)

| Area              | Exports                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render wrappers   | `renderWithRouter`, `renderWithEntitlementRoute`, `renderWithOrganizationRoute`, `renderWithQueryClient`, `createQueryClientWrapper`, `createTestQueryClient` |
| Grid helpers      | `renderCell(column, item)`, `renderColumnCell`, `columnByName(columns, name)`, `highlightValues()`                                                            |
| Modal helpers     | `triggerModalSubmit(mockModal)`, `triggerModalCancel(mockModal)`                                                                                              |
| Factories         | `makeAccount`, `makeClientAccount`, `makeDatasource`, `makeDatasourceDetail`, `makeEmployee`, `makeEntitlement`, `makeOrganization`                           |
| Shared jest mocks | `~test-utils/mocks/<name>` — one per file; browse `frontend/src/test-utils/mocks/`                                                                            |

Each mock file exports a **spy** (`mockUseX`) and a **module shape**
(`mockXModule`) wired to call it. Reference specs, all three prelude sizes:
`frontend/src/features/organizations/details/data-sources/`. Coverage floor:
85% (`docs/conventions/testing.md`).

`jest.config.js` maps `@amcharts/amcharts5` to an empty stub. A spec that
renders `XyChart` or `DonutChart` mocks the wrapper file with
`~test-utils/mocks/chartWrappers`, or the real one calls into the stub.

### Mocked API

The dashboard has no backend yet. `features/dashboard/api/useDashboardApi.ts`
answers through `mockResponse`; each getter is the one line to swap for
`http<T>()`. Every card is counted from one file,
`features/dashboard/mock/organizations.json`, by the builders beside it — a
new card adds a field to those records, never a second fixture. The dashboard sits behind
`FEATURE_FLAGS.dashboard` (on by default); `localStorage` key
`ffc.flag.dashboard` set to `false` hides it after a reload.

## Entities and feature folders

Features live in `frontend/src/features/<entity>/`:

- `organizations/` — organization CRUD and details (users, data sources, events). Alias **`~organizations/*`**.
- `entitlements/` — list, details, create wizard. Alias **`~entitlements/*`**.
- `dashboard/` — the mock-driven POC views (`~features/dashboard/*`). A view is a route in
  `app/App.tsx` and an item of the main menu in `app/layouts/MainLayout.tsx` — there is no tab
  bar; a route alone is reachable by URL only. The two in the menu sit at the top level
  (`/adoption`, `/users`), the rest under `/dashboard`; all share the `Dashboard` filter shell.
  A view behind `RouteGuard` keeps its roles in a `.ts` both read (`accessRoles.ts`), or the
  menu links a role to a 403.

## i18n and locales

- **Hook:** `useFixedT(prefix)` from `~shared/hooks/useFixedT`
- **Resource file:** `frontend/src/i18n/en.json`
- **Top-level namespaces:** `organization`, `organizations`, `entitlement`, `entitlements`, `datasource`, `dashboard`, `shared`, `errorPage`. Singular holds detail-page strings, plural the list, grid and wizard actions.
- **Key separator:** `:` (not `.`)
- **Sort script:** `npm run translations:sort`

## MPT host integration

From `~shared/providers/MPTContextProvider`: `useHasMPTHost()` detects the
iframe host runtime, `useIsRootPage()` is distinct from it, `useMPT()`,
`useMPTAuth()`, `useMPTData()` read the host context. See
[`docs/architecture/mpt-host.md`](../../../docs/architecture/mpt-host.md).

The portal gives the iframe the viewport below its own header, and the page
scrolls inside the frame, in the DS `Navigation.Content`. `position: sticky`
and `100vh` work against it; `100vh` less `$header-bar-height` (`_tokens.scss`)
is the room under the header bar.

## Git

| Item           | Value                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Default branch | `main`                                                                                                                               |
| Tracker        | Jira `MPT-<n>`                                                                                                                       |
| Branches       | `MPT-<n>-<summary>` or `feature/MPT-<n>-<summary>`; `-bp` / `_hf` for backports and hotfixes; `sandbox/*` for POCs                   |
| Commits        | `MPT-<n> <summary>` or Conventional (`feat(<area>): …`); not parsed — no changelog tool                                              |
| Release        | publishing a GitHub release runs `.github/workflows/release.yml`                                                                     |
| CI             | `frontend-tests.yaml` on PRs and on `main`, `release/*`: `test:coverage`, then `check:all`; `backend-tests.yaml`; Sonar quality gate |
| Hooks          | no git hooks and no shared Claude Code hooks; a clone's untracked `.claude/settings.local.json` may add its own                      |

## Do not touch

- `static/` — esbuild output.
- `frontend/src/api/ffc-api-model/` and `ffc-api-model.json` — generated by `npm run generate:api`.
- `node_modules/`, `pg_data/`, `frontend/coverage/`, `e2e/playwright-report/`.

## Keeping this file honest

Change a value here in the same commit that changes it in the code, and the
convention doc in `docs/conventions/` that describes it.
