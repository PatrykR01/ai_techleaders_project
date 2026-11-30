# Code review rules

Applied automatically by `om-code-review` / `om-auto-review-pr`, in addition to `.ai/review-checklist.md` (module vertical-slice checklist) and the rules in `AGENTS.md`.

## Priorities

1. **Correctness** — behavior matches the brief/spec; edge cases, error paths and concurrency are handled.
2. **Security & tenancy** — `tenantId`/`organizationId` derived from trusted context, never from payloads; missing scope fails closed; no role-name guards; no secrets in code, logs or responses.
3. **Contracts** — routes, schemas, IDs, events, ACL features and CLI changes follow `BACKWARD_COMPATIBILITY.md` and `.ai/guides/upstream/BACKWARD_COMPATIBILITY.md`.
4. **Maintainability** — smallest complete slice, no workarounds where a clean seam exists.

## Repo-specific checks

- App code lives in `src/modules/<id>/`; entities in `data/entities.ts`; no cross-module ORM relations (IDs, snapshots, events, enrichers instead).
- Every API route has per-method `metadata` and an `openApi` export; CRUD goes through commands / `makeCrudRoute`; effects (events, cache, indexing) run post-commit.
- Editable records expose `updated_at`/`updatedAt`; custom update/delete clients send the version and surface 409s.
- UI uses `CrudForm`/`DataTable`, shared primitives and tokens; no raw `fetch`/`<form>` in admin pages, no hard-coded status colors or user strings (i18n keys in `i18n/<locale>.json`); loading/empty/error/conflict/keyboard/a11y states covered.
- Migrations come from `yarn db:generate`; only intended SQL/snapshot changes; shipped migrations and `.mercato/generated/**` are never hand-edited.
- Discovery changes (routes, pages, events, widgets, agents, `src/modules.ts`) are accompanied by `yarn generate`.
- Business logic in `src/modules/**` has unit tests and `yarn test:coverage` stays at 100%; thresholds and `collectCoverageFrom` are not loosened to pass. `istanbul ignore` carries a one-line reason.
- New user-facing flows add an agent-browser scenario `.ai/qa/tests/agent-browser/TC-<AREA>-<NNN>-<slug>.sh`.
- Run records: each commit of a task appends to its `.ai/runs/<date>-<slug>.md`.

## Validation gate

`yarn generate`, `yarn typecheck`, `yarn lint`, `yarn ds:check`, `yarn i18n:check-hardcoded`, `yarn test:coverage`, `yarn build`, `yarn test:integration:agent-browser`. Never migrate to validate.

## Severity

- **Blocker** — tenant/data leak, auth bypass, data loss, broken contract, failing gate.
- **Major** — wrong behavior, missing guard/version/undo, missing tests for business logic, missing 409 handling.
- **Minor** — style, naming, small simplifications, missing a11y/i18n polish.
- **Nit** — optional; never blocks.
