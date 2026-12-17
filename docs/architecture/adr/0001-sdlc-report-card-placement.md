# ADR 0001: The SDLC Report Card lives in its own module

- **Status**: Accepted
- **Date**: 2026-12-09
- **Jira**: [ENGPROD-10434](https://redhat.atlassian.net/browse/ENGPROD-10434) (blocking [ENGPROD-10573](https://redhat.atlassian.net/browse/ENGPROD-10573))

## Context

The SDLC Report Card is a leadership-defined set of 33 measurements of engineering delivery health,
computed as dbt models in the `hporgpulse` Dataverse aggregate product and surfaced in Org Pulse.
Steps 3–5 of its pipeline (Snowflake client, rubric evaluator, view) need a home in this repo, and
[AGENTS.md](../../../AGENTS.md) constraint 4 says new pages go in existing modules when the domain
overlaps — only create a new module for a genuinely distinct domain. This ADR records why the
report card gets its own module despite that constraint pointing the other way.

Note: constraint 4's module list (`releases`, `system-health`, `upstream-pulse`) is stale — those
modules live in `rhai-org-pulse`, not this checkout. The constraint's *principle* still applies and
is answered below.

## Decision

The SDLC Report Card is a new module: `modules/sdlc-report-card/`, owning presentation and scoring
only — no metric computation (constraint 3: the app displays and does not compute; the ratios
arrive pre-computed from `hporgpulse_db.marts`).

## Options considered

### 1. A new `modules/sdlc-report-card/` module — chosen

Pure presentation and scoring: a provider-backed refresh handler normalizes warehouse rows into
`data/sdlc-report-card/metrics.json` (the [ENGPROD-10433](https://redhat.atlassian.net/browse/ENGPROD-10433)
contract), the rubric evaluator tiers them, and a view renders the 33 rows.

### 2. A view inside `ai-impact` — rejected

The honest contender. `ai-impact` already owns rubric-based scoring (RFE assessments, feature and
test-plan quality), so it is not an absurd home, and constraint 4 points at it. Rejected because
the two rubrics answer different questions for different audiences from different data sources:
`ai-impact` scores *the quality of AI-assessed work items* from live Jira/GitHub fetching, while
the report card scores *team delivery health for leadership* from a warehouse contract
(`metrics.json`) that a Snowflake provider fills. Sharing a directory would couple an established
module to a new data pipeline, a new provenance model (`source`/`dataAsOf`), and a
leadership-facing page that has nothing to do with AI impact.

### 3. The `registerReport` seam — rejected

Originally described as a platform seam; that is not what it is. `registerReport` is a
team-tracker client-side contribution slot, registered through
`platform/<name>/team-tracker-contributions.js` and rendered inside team-tracker's Reports hub. A
33-row org-level leadership report does not belong in team-tracker's per-team report list.

## Consequences

- **Navigation**: one nav entry (`SDLC Report Card`), org roll-up view. Per-team views, if wanted
  later, are additional views in the same module, not new modules.
- **Permissions**: scopes follow the standard `<slug>:read` / `<slug>:write` pattern —
  `sdlc-report-card:read`, `sdlc-report-card:write`.
- **Data access**: `readFromStorage` / `writeToStorage` only for application data (constraint 2 —
  recorded here, not chosen). The committed CSV *source* fixture is module code, read from the
  module directory; the `metrics.json` output it produces goes through the storage abstractions.
- **Naming**: do not name a component `ReportCard` — `@org-pulse/core` already ships
  `modules/team-tracker/client/reports/ReportCard.vue` (unrelated), and the collision would confuse
  the next reader.
