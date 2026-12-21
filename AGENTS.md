# Agent Conventions

Vendor-neutral conventions for AI agents working on this codebase. Tool-specific configuration
should import this file rather than duplicating these conventions.

## Project Overview

**Org Pulse** — a modular engineering dashboard connecting Jira, GitHub, and
GitLab data with a team roster to surface delivery insights. Vue 3 + Express,
deployed on OpenShift via ArgoCD.

## Architecture

This repo is the **HP Engineering consumer** of [`@org-pulse/core`](https://github.com/red-hat-data-services/org-pulse-core).
Core platform code (app shell, shared utilities, team-tracker module) is installed as an
npm dependency and symlinked into the workspace by `npm run setup`.

- **Core platform**: `@org-pulse/core` npm package — app shell, shared client/server code, team-tracker module
- **Frontend**: Vue 3 SPA (`<script setup>`), Vite 8, Tailwind CSS 3, Chart.js 4
- **Backend**: Express (port 3001), thin `server/index.js` wrapper calling core's `startServer()`
- **Modules**: HP Eng modules in `modules/<slug>/` with `module.json` manifests, auto-discovered
- **Exporter**: `exporter/` contains the Python Cyborg snapshot exporter; see `exporter/README.md`
- **Auth**: OpenShift OAuth proxy in prod; no auth locally (uses `ADMIN_EMAILS`)
- **Storage**: Local filesystem (`./data/`), mounted as PVC in OpenShift
- **Shared code**: `shared/client/` and `shared/server/` (from core), importable via `@shared` alias
- **Platform extensions**: `platform/` holds HP Eng-specific core UI customizations
  (e.g., About page tabs), importable via `@platform` alias. Separate from modules — see `docs/PLATFORM.md`

See `docs/MODULES.md` for the module development guide.

## Pull Request Risk Assessment

Use the [standard PR risk assessment rubric](https://github.com/openshift-eng/ai-helpers/blob/4baa34dfd65094ec8e4381821e4367a76eeef45e/plugins/openshift-developer/skills/pr-risk-assessment/SKILL.md)
with the deployment paths and failure modes below.

- **How changes ship.** Konflux builds separate HP frontend and backend images
  on matching pushes to `main`. ArgoCD deploys the images to OpenShift. PR runs
  produce temporary validation images. Check each run's path filters, source
  revision, and output image. A push filter can let one image advance while the
  other stays stale. Trace what runs together after rollout.
  [Konflux pipelines](.tekton/) · [Image definitions](deploy/)
- **Core and dependency updates.** Local setup uses the locked `@org-pulse/core`
  npm package. Production inherits Core's server, storage, and auth from the
  backend image and builds the UI in the Core frontend builder. Check the
  resolved Core version against the backend base and both frontend base tags.
  Trace upstream changes through HP module and platform contracts. For other
  dependency or lockfile changes, check where the package is actually installed,
  including Dockerfile installs such as Mermaid. A dev-only update with no
  effect on shipped artifacts can be Low. A Core regression that prevents
  startup or sign-in for existing users can be Critical.
- **Existing routes, refresh jobs, and stored data.** Trace module manifests and
  platform contributions to their registered routes, admin and API-token scope
  checks, refresh jobs, and exported files. HP Automation sections share a module
  context and export hook. Bug Pipeline reads Refine's snapshot, so changes to
  Refine's saved data also affect Pipeline. Check existing bookmarks and API
  callers, old PVC data, and what a failed refresh leaves behind. Exposure of
  protected data, loss of access across the app, or destructive writes to shared
  data can be Critical.
  [Module guide](docs/MODULES.md) · [Platform guide](docs/PLATFORM.md) · [Data formats](docs/DATA-FORMATS.md)
- **Reporting and external sources.** Jira project and label filters, GitHub
  repository mappings, deduplication, and SDLC scoring thresholds can change
  reported totals, team attribution, or scores on the next refresh or read.
  Check which views consume the result and how they represent stale, missing,
  or synthetic data. A reporting change confined to one dashboard is typically
  Moderate. The PR Risk Assessment view counts labels produced by Chai.
  [HP Automation](modules/hp-automation/) · [SDLC Report Card](modules/sdlc-report-card/)
- **Cyborg roster snapshots.** The standalone Python exporter has its own image.
  An external publication step supplies Core with a complete roster.
  Check scope, stable UID normalization, freshness, rejection of partial data,
  and which person-level fields are emitted or logged. A snapshot that replaces
  a valid roster with incomplete or out-of-scope data, or exposes person-level
  data beyond its authorized audience, can be Critical.
  [Exporter contract](exporter/README.md#snapshot-behavior)

## Hard Constraints

These are non-negotiable. Every PR should be checked against them.

### 1. No cross-module imports

Modules import only from `@shared`. Cross-module data **reads** go through
`readFromStorage()` for files listed in another module's `module.json > export.files`.
Cross-module **writes** go through localhost HTTP calls to the owning module's
API endpoint (internal API pattern), ensuring the owning module's write
coordination (mutexes, index rebuilding) is respected. The dependency must be
declared in `module.json` via `"requires"`. Never import directly from
another module's directory.

### 2. Use storage abstractions for all data

Dashboard modules must use `readFromStorage` / `writeToStorage` for application
data files. Never construct raw filesystem paths in modules. These abstractions
handle demo mode, path-traversal safety, and the PVC mount. The standalone
exporter is outside the module storage layer and writes its configured snapshot
output as documented in `exporter/README.md`.

### 3. The app is a display layer, not a compute engine

If something requires significant computation — complex aggregations across
hundreds of Jira issues, ML scoring, data enrichment, bulk cross-referencing —
it belongs in an external process (CI pipeline, GitLab job, scheduled task)
that pushes pre-computed results into the app. The app backend should do
lightweight fetching, caching, and serving. The releases module's execution
pipeline (GitLab CI artifact fetch) and AI Impact assessments are good
examples of this pattern: external pipelines push data via the bulk API
endpoints.

### 4. New pages go in existing modules when the domain overlaps

Only create a new module when it has a genuinely distinct domain with no
conceptual home in an existing module. If a feature is a new way to look at
data that relates to an existing module's purpose, add it as a view there.
Current modules: ai-impact, releases, system-health, team-tracker,
upstream-pulse.

### 5. Platform extensions are not modules

`platform/` customizes core chrome (tabs, panels, branding) for specific
deployments. `modules/` are for feature domains. Don't put deployment-specific
UI customizations in a module, and don't put feature domains in `platform/`.
See `docs/PLATFORM.md`.

### 6. No TypeScript in the dashboard

Dashboard code uses plain JavaScript throughout. CommonJS (`require`) for
server-side code, ES modules (`import`) for frontend code. The standalone
Cyborg exporter is Python and is maintained separately under `exporter/`.

### 7. API routes require OpenAPI annotations

Every new or modified Express route handler must have an `@openapi` JSDoc
annotation. CI enforces a minimum operation count via `validate:openapi`.

### 8. Keep documentation in sync

Documentation changes must land in the same PR as the code they describe:

- **Data format changes** → update `docs/DATA-FORMATS.md` and `fixtures/`
- **Module system changes** → update `docs/MODULES.md`
- **Node.js version changes** → update `README.md` and `CONTRIBUTING.md` to match `package.json`
  engines field
- **Exporter Python version changes** → keep `.tool-versions` and the builder/runtime Python
  image versions in `deploy/hp-eng.exporter.Dockerfile` aligned; update exporter setup docs
- **npm scripts or Makefile commands** (additions, removals, or changes) → update Commands
  section in `README.md`
- **Testing stack changes** (test frameworks added/removed from `package.json` devDependencies,
  test types added/removed from `tests/`, or test-related scripts/Makefile targets added/removed/changed)
  → update `README.md` (Tech Stack), `docs/MODULES.md` (Testing), and `CONTRIBUTING.md` (Testing)

### 9. Module code must not read secrets from `process.env`

Declare secrets in `module.json` under `secrets` and read them from
`context.secrets` or `context.resolveSecret()`. Use shared client factories
(`createJiraClient`, etc.) with credentials from `context.secrets`. An ESLint
rule (`no-module-process-env`) enforces this — CI will reject violations.
Non-secret config (e.g. `JIRA_HOST`, `DEMO_MODE`) is exempt. See
`docs/MODULES.md` for the secrets guide.

## Code Style

- `<script setup>` for Vue components
- Tailwind CSS utility classes; custom `primary` palette in `tailwind.config.mjs`
- Composables for shared state logic (`shared/client/composables/`)
- Always run `npm run lint` before committing — CI rejects lint failures
- A pre-commit hook (`lint-staged` + `husky`) auto-runs ESLint on staged files

## Testing

- **Unit tests**: Vitest + @vue/test-utils for frontend, Vitest for backend
- **Smoke tests**: Playwright against production containers (verify app loads)
- **Integration tests**: Playwright module-specific tests (`make test-module MODULE=<name>`)
- **Validation**: `npm run validate:modules` for module manifests, `npm run validate:platform`
  for platform extensions
- **Exporter**: Python 3.11 `unittest`; run `make test-exporter`. Build its image with
  `make build-exporter-image`, then run `make exporter-smoke-test` to check its `--help` CLI.
- Run `npm test` before committing

**Integration test enforcement:** PRs that modify files in `modules/` (views, components,
server routes, server logic) **require** corresponding integration test updates.
This is enforced during code review.

## Commands

```bash
npm run setup                    # Symlink core platform into workspace (run after npm install)
npm run dev:full                 # Start Vite (5173) + Express (3001)
npm run dev                      # Vite only
npm run dev:server               # Express only (needs .env)
npm test                         # Run all tests
npm run test:watch               # Watch mode
npm run lint                     # Lint check
npm run build                    # Production build
npm run validate:modules         # Validate module manifests
npm run validate:platform        # Validate platform extension manifests
npm run validate:openapi         # Validate OpenAPI annotations
npm run validate:dockerfile-deps # Verify Dockerfile deps match package.json

# Container-based tests (requires Docker/Podman)
make smoke-test                 # Run smoke tests against HP Eng images
make test-module MODULE=<name>  # Run integration tests for a module
make test-exporter              # Run Cyborg exporter Python unit tests
make build-exporter-image       # Build the standalone Cyborg exporter image
make exporter-smoke-test        # Run the built exporter image with --help
```

`exporter-smoke-test` requires the exporter image to have been built first; it
uses `exporter-smoke-local` by default, configurable with `EXPORTER_IMAGE`.

## Agent Instruction Files

| File | Purpose | Audience |
|------|---------|----------|
| `AGENTS.md` (this file) | Project conventions + hard constraints | All AI agents |
| `CONTRIBUTING.md` | Getting started, workflow | Human contributors |
| `docs/MODULES.md` | Module development guide | All |
| `docs/PLATFORM.md` | Platform extensions guide | All |
| `docs/DATA-FORMATS.md` | JSON schemas for data files | All |
