# PCC Porada — Tech Stack, Engineering Standards, Coding Standards & Design Patterns

**Date**: 2026-11-28
**Status**: Draft
**Related**: `.ai/specs/2026-11-28-pcc-porada-crm-mvp.md` (functional MVP plan), `README.md`, `AGENTS.md`

> Research basis: the installed Open Mercato 0.9.0 guides and `package.json`, the existing `b2g_clients` and
> `experts` modules, and the author's knowledge of market leaders (Preply, Cal.com, Calendly, DevMentor-style
> mentoring portals). No live web research was run in this session. Every external legal or regulatory
> claim (VAT, KSeF, payment terms) is marked **verify** and listed in Open Questions.

## TLDR

This is the normative technical baseline for the PCC Porada CRM & Expert Portal. The stack is **fixed by
the platform** (Open Mercato 0.9.0: Next.js 16, React 19, TypeScript strict, MikroORM 7 on PostgreSQL, Zod 4,
awilix DI). The spec's value is therefore not choosing a framework. It sets (1) what we deliberately turn
on or off, (2) the engineering gates that keep a B2G financial system correct, (3) the coding standards, and
(4) the domain design patterns (money, VAT, booking state machine, hour-pool ledger, buyer/recipient
snapshots) that must not be reinvented per module.

Decisions already made by the requester: **EU-region hosting**, **AI in the development workflow only**,
**KSeF = data-ready only**, **no online card payments in MVP**, **one spec in three parts**.

## Problem Statement

- The repo has a working Phase 1 (`b2g_clients`, `experts`) but no written, enforceable standard for the
  money/VAT/ledger work coming in Phases 2–4. Those phases carry legal and financial risk.
- Rules are scattered across `AGENTS.md`, `.ai/guides/*`, and one MVP plan. Nothing says what a module
  *must* contain, which installed modules are *off*, or what "done" means.
- There is **no CI** (`.github/` is absent). The gates in `.ai/agentic.config.json` run only locally.
- The `package.json` installs far more than the MVP needs (Stripe, Akeneo sync, Discord/APNS/FCM channels, etc.).
  Unused surface is attack surface and upgrade cost.

## Overview and Success Measures

- **Primary outcome:** every MVP module ships through the same gates, and no financial or legal rule is
  implemented outside the shared patterns below.
- **Leading indicators:** CI green on every PR; zero cross-tenant leaks in security tests; 100% of money
  amounts handled through the `Money` value object; 100% of state changes on bookings/ledger via commands.
- **Baseline:** local-only gates, no CI, no written money or ledger standard.
- **Market reference:**
  - *Preply* — adopt: search-by-specialization, slot grid, timezone-correct booking. Reject: marketplace commission
    escrow and card checkout (B2G pays on invoice).
  - *Cal.com* — adopt: availability rules + date overrides + buffers as separate concepts; double-booking
    prevented at the database level. Reject: its multi-provider calendar sync (not MVP).
  - *Public-sector procurement portals* — adopt: explicit approval/verification state before order is
    valid. Reject: tender workflow (out of scope).

## Goals

- **REQ-001** — Stack decision records (ADR table) for every runtime component, including what is disabled.
- **REQ-002** — CI pipeline running the repo's validation ladder on every PR; branch protection documented.
- **REQ-003** — Coding standards: TypeScript, module layout, naming, validation, i18n, UI primitives, enforced by lint/ds-check where possible.
- **REQ-004** — Money, VAT, and rounding standard (`Money` value object, integer minor units, single VAT decision function).
- **REQ-005** — Booking state machine and double-booking prevention standard.
- **REQ-006** — Append-only hour-pool ledger standard (reserve/release/settle, idempotent).
- **REQ-007** — Buyer/recipient snapshot standard (immutable legal data on orders/invoices).
- **REQ-008** — Security and RODO standard (tenant isolation, encryption map, retention, audit, no PII in logs).
- **REQ-009** — Testing standard: pyramid, mandatory oracles per module, coverage of money paths.
- **REQ-010** — Observability and operations standard (EU hosting, backups, migrations policy, runbook).
- **REQ-011** — KSeF-readiness data standard (FA(3)-mappable invoice model, no live submission).

## Non-goals

- Live KSeF submission, card payments, calendar sync (Google/Outlook), video-meeting provisioning, LLM features in the product.
- Replacing the platform or ejecting installed modules.
- Re-documenting Open Mercato framework behaviour (see `.ai/guides/*`).

## Proposed Solution

Three parts in one document. **Part A — Stack and platform** (ADRs). **Part B — Engineering and coding standards**
(process, gates, code rules). **Part C — Domain design patterns** (money, VAT, booking, ledger, snapshots).
Each pattern lives as a small shared library inside the owning module (not a new package) and is
exercised by that module's tests.

### Design Decisions and Alternatives (Part A — stack ADRs)

| ID | Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|---|
| ADR-01 | Open Mercato 0.9.0 overlay; app modules in `src/modules/<id>` with `from: '@app'` | Already installed; RBAC, audit, events, encryption, query index come free | Fork or eject core modules | Upgrade cost; `AGENTS.md` forbids without approval |
| ADR-02 | TypeScript strict, Node ≥ 24, yarn 4 | Already enforced by `preinstall` and `tsconfig` | JS or looser TS | Money code needs type safety |
| ADR-03 | PostgreSQL via MikroORM 7; migrations generated by `yarn db:generate` and reviewed | Platform contract | Prisma/Drizzle | Breaks discovery, encryption, scoping |
| ADR-04 | Zod 4 for all validation (API input, command input, config) | Platform contract; shared FE/BE | Class-validator | Parallel mechanism |
| ADR-05 | Money = integer **grosze** (minor units) in `bigint`/`int`, currency `PLN`; rates as basis points or enum (`23`, `zw`); no floats anywhere | Binary floats break invoicing | `numeric` strings or decimal.js everywhere | Acceptable for storage later; integer minor units is simplest to audit. Use `numeric(14,2)` only where the platform's currency module requires it |
| ADR-06 | Time: store UTC `timestamptz`; display and recurrence in `Europe/Warsaw` using `date-fns-tz`; availability rules store local wall-clock + zone | DST correctness for weekly slots | Store local times | DST bugs |
| ADR-07 | Redis (already in `docker/redis`) for cache/queue/locks; EU-region managed Postgres and Redis in production | Platform contract; Q1 answer | Self-hosted on-prem | Q1 allows any EU region; revisit if Poland-only is later required |
| ADR-08 | Async work through platform queue/events/scheduler; effects only post-commit | Platform contract | Ad hoc cron, `setTimeout` | Forbidden by `AGENTS.md` |
| ADR-09 | Email via the installed Resend channel (EU sending domain) or SES `eu-*`; templates with `react-email` | Already installed | New provider | Not needed |
| ADR-10 | **Disabled/unused in MVP:** Stripe gateway, `sync-akeneo`, Discord/APNS/FCM/Expo/IMAP/Gmail channels, `tillio`, checkout shopper flow, enterprise SSO/security unless later approved | Q4 answer; smaller attack surface | Leave enabled | Review each at Phase 0; remove from `package.json` only with approval (dependency change) |
| ADR-11 | AI limited to dev workflow (`.ai/`, MCP, `AGENTS.md`); no product feature sends case content to an LLM; `ai_assistant`/`agent_*` modules stay off in production | Q2 answer; RODO | Case summaries via LLM | Deferred; needs DPA, redaction, EU provider |
| ADR-12 | Invoicing: app module `b2g_billing` stores FA(3)-mappable data; no external invoicing system in MVP | Q3 answer | External invoicing SaaS | Deferred; revisit with KSeF live phase |
| ADR-13 | UI: platform `CrudForm`, `DataTable`, design-system tokens; custom component only for the availability calendar (`react-big-calendar` already installed) wrapped in platform shell | `AGENTS.md` | Custom UI kit | Forbidden without exception |
| ADR-14 | Tests: Jest (unit/command), Playwright via `yarn test:integration:ephemeral` (API + UI) | Already configured | Cypress | Parallel tooling |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Nabywca (Buyer) | Legal entity on the invoice (NIP checksum-validated, unique per org) | `b2g_clients:buyer` | 400 invalid NIP; 409 duplicate |
| Odbiorca (Recipient) | Unit using the service; belongs to exactly one Buyer | `b2g_clients:recipient` | 409 if buyer inactive or has live recipients on delete |
| Snapshot | Immutable copy of buyer and recipient legal data at order time; never joined live | `b2g_billing:order` | Edits to the live buyer never change issued documents |
| Money | `{ amount: integer minor units, currency: 'PLN' }`; arithmetic only via the `Money` helper | `shared/money` in `b2g_billing` | Throws on currency mismatch, overflow, non-integer |
| VAT decision | `decideVat(order, declaration) → '23' \| 'zw'`; `zw` only if a valid declaration (≥70% public funds) exists, with legal basis text recorded; **verify** legal basis (commonly cited: art. 43 ust. 1 pkt 29 lit. c u.p.t.u.) | `b2g_billing` | Missing/expired declaration → `23` and a backoffice warning; never silently exempt |
| Payment term | 14 or 30 days after service completion; due date computed from `completed_at` in `Europe/Warsaw`; **verify** statutory limits for public buyers | `b2g_billing:order` | Out-of-range term → 400 |
| Booking | One expert, one recipient, `[starts_at, ends_at)` half-open UTC interval | `consultations:booking` | Overlap → 409 `slot_taken` |
| Booking state machine | `pending → confirmed → completed`; `pending/confirmed → cancelled`; `confirmed → no_show`; terminal states immutable | `consultations` | Illegal transition → 409 |
| Hour-pool ledger | Append-only entries `reserve`, `release`, `settle`; balance = sum; unique `(booking_id, kind)` | `hour_quotas:ledger_entry` | Duplicate → no-op (idempotent); negative available balance → 409 `insufficient_hours` |
| Karta Kazusu | Case description + attachments + legal acts, visible only to booking participants and backoffice | `consultations` + `attachments` | Foreign access → 404 (not 403) to avoid enumeration |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Urzędnik (`b2g_official`) | Search experts, book within active package, submit case card | Own recipient (and buyer's pool) | `experts.view`, `consultations.book`, `hour_quotas.view` |
| Ekspert (`expert`) | Manage own availability, handle cases, see own settlements | Own `expert_id` only | `experts.manage_own`, `consultations.handle`, `settlements.view_own` |
| Backoffice (`pcc_backoffice`) | Verify orders, assign packages, oversee invoicing | Organization | `*.manage`, `b2g_billing.verify`, `b2g_billing.invoice` |

`tenantId` and `organizationId` come only from the authenticated session; payloads never carry scope; missing scope fails closed.
Pages and APIs gate on **features**, never role names. "Own" rules are enforced in the command/query layer by
mapping the authenticated user to `expert_id`/`recipient_id`, not by trusting client IDs.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Module | Integration seam | Why |
|---|---|---|---|---|
| Auth, users, roles | Reuse | `auth` | features in `acl.ts`; roles seeded in `setup.ts` | Installed |
| Tenancy and orgs | Reuse | `directory` | trusted context | Installed |
| Audit, undo | Reuse | `audit_logs` via commands | command registry | Installed |
| Attachments (case files) | Reuse | `attachments` | attachment IDs on case card | Installed |
| Notifications and email | Reuse | `notifications` + channel | events → subscribers | Installed |
| Buyer/Recipient | App-own | `b2g_clients` | scalar IDs + snapshots | Not CRM `customers` (not enabled) |
| Experts + availability | App-own | `experts` | IDs | Done in Phase 1 |
| Bookings + case card | App-own | `consultations` (Phase 2) | events to ledger | Distinct invariants |
| Hour quotas | App-own | `hour_quotas` (Phase 3) | events from bookings | Ledger separation |
| Orders, VAT, invoices, settlements | App-own | `b2g_billing` (Phase 4) | events from bookings | Financial rules isolated |

## Architecture and Data Flow

```text
Urzędnik -> POST /api/consultations/bookings (command: create_booking)
              -> overlap check + insert (tx)          -> event consultations.booking.created
hour_quotas subscriber (post-commit, idempotent) -> ledger `reserve`   (fails → booking auto-cancelled via event)
Ekspert -> command: complete_booking                   -> event consultations.booking.completed
hour_quotas subscriber -> ledger `settle`; b2g_billing subscriber -> order line + settlement accrual
Backoffice -> verify declaration -> decideVat -> issue invoice (FA(3)-mappable record, no submission)
```

- **Module boundaries:** `consultations` (time + case), `hour_quotas` (balance), `b2g_billing` (money/legal). Reserve and
  booking cannot be one transaction across modules, so the flow is *saga-style*: booking is `pending` until
  the reserve event is acknowledged, with a compensating cancel. Merge `hour_quotas` into `consultations` only if
  this proves too fragile in Phase 3 (recorded as a risk).
- **Extension points:** UMES widgets/menus for backoffice dashboards; no edits to installed code.
- **Alternatives considered:** single `pcc` mega-module (rejected: unclear ownership, big migrations); synchronous cross-module calls (rejected: breaks isolation).
- **Compatibility:** event names and API paths are public contracts; follow `.ai/guides/upstream/BACKWARD_COMPATIBILITY.md` before changing them.

## User Journeys

### Journey J-001 — Book a consultation within the institutional pool

1. Urzędnik opens `/backend/experts`, filters by specialization (KPA, Zamówienia publiczne…), opens an expert.
2. Picks a slot (shown in `Europe/Warsaw`), fills the Karta Kazusu (facts, attachments, legal acts), submits.
3. Booking becomes `pending`, hours are reserved; expert is notified; on acceptance it becomes `confirmed`.
4. Failures: slot taken (409, refresh slots), insufficient hours (409 with remaining balance), permission denied (403), stale edit (409 conflict dialog).

### Journey J-002 — Complete, settle, and invoice with VAT exemption

1. Expert marks the session `completed`; ledger `settle`s the reserved minutes.
2. Backoffice sees the order, verifies the ≥70% public-funds declaration, system applies `zw` with legal basis text.
3. Invoice record is created with buyer/recipient snapshots and a due date of 14/30 days after completion.
4. Failure: no valid declaration → `23%` with a warning; re-verification recomputes via a new document version, never by editing an issued one.

## UI and Interaction Contracts

This spec adds no new pages. Phases 2–4 must each extend their own spec section with route tables per
`SPEC-000-template.md`. Binding rules for every page:

| Surface | Standard |
|---|---|
| Lists | `DataTable` with server pagination, filters, sort; display names, never raw IDs |
| Create/edit | `CrudForm`; version (`updatedAt`) sent on update/delete; 409 shows the conflict recovery dialog |
| Reads/writes | shared API helpers; no raw `fetch`, no raw `<form>` |
| Reference fields | scoped picker showing display names (buyer, recipient, expert) |
| States | loading, empty, error, conflict, permission-denied, success; keyboard-only operable; light + dark; narrow width |
| Strings | all in module `i18n/{pl,en,…}`; **Polish is the primary locale**; money/date via `Intl` with `pl-PL` |
| Calendar | the single approved custom surface: `react-big-calendar` inside platform `Page`/`PageBody`; focus-visible, keyboard slot selection, text alternative for each slot |

## Data Models

Shared columns for every app entity:

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID, required | PK | no | assigned in command (see Phase 1 pitfall) |
| `tenant_id`, `organization_id` | UUID, required | composite indexes with business keys | no | trusted context only |
| `created_at`, `updated_at` | timestamptz | `updated_at` = optimistic-lock version | no | updated on every edit |
| `deleted_at` | timestamptz, null | soft delete | no | never for ledger or issued documents |

Pattern-specific rules:

- **Booking:** `EXCLUDE USING gist (expert_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE status IN ('pending','confirmed')` (needs the `btree_gist` extension, added in a reviewed migration) so double-booking is impossible even under concurrency. Buffers are applied when computing slots, not stored on bookings.
- **Ledger:** no `updated_at`/`deleted_at`; `UNIQUE (tenant_id, booking_id, kind)`; corrections are new entries.
- **Issued documents (order/invoice):** immutable after issue; stored snapshots for buyer, recipient, expert display name, VAT decision (rate, basis text, declaration ID and version).
- **Encryption map:** email, phone, case-card free text, and case attachments' metadata that may name persons. NIP/REGON of public bodies are not secret and stay searchable.
- **Retention:** invoices and accounting records per statutory period (**verify**, commonly 5 years from year-end); case cards per a documented policy (Q-006) with a purge command and audit entry.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and gate | Input | Success / event | Errors and concurrency | Req |
|---|---|---|---|---|---|---|
| `POST` | `/api/consultations/bookings` | auth + `consultations.book` | slot, case card | 201 + `consultations.booking.created` | 400/403/409 `slot_taken`/`insufficient_hours` | REQ-005 |
| `POST` | `/api/consultations/bookings/:id/transition` | auth + feature per transition | `{ to, version }` | 200 + `…booking.{confirmed,completed,cancelled}` | 409 illegal transition / stale version | REQ-005 |
| `GET` | `/api/hour_quotas/packages` | auth + `hour_quotas.view` | filters | `{ items, totalCount }` | 400/403 | REQ-006 |
| `POST` | `/api/b2g_billing/orders/:id/verify-declaration` | auth + `b2g_billing.verify` | declaration | 200 + `…order.vat_decided` | 400/409 | REQ-004 |

Standards: CRUD via `makeCrudRoute`; custom commands as guarded routes; per-method `metadata` + `openApi`;
error body `{ error: { code, message } }` with stable machine codes; idempotency key header on every
money-affecting POST; list endpoints cap `pageSize`.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit |
|---|---|---|---|---|
| `consultations.booking.created` | consultations | hour_quotas | ledger `reserve` | idempotent by `(booking_id, kind)`; failure emits `hour_quotas.reservation.failed` → booking cancelled |
| `consultations.booking.completed` | consultations | hour_quotas, b2g_billing | `settle`; order line; expert accrual | idempotent; dead-letter alert after N retries |
| `consultations.booking.cancelled` | consultations | hour_quotas, notifications | `release`; notify | idempotent |
| `b2g_billing.order.overdue_check` | scheduler (daily) | b2g_billing | flag overdue, notify backoffice | safe to re-run |
| `*.reminder` (24h before) | scheduler | notifications | email reminder | at-most-once per booking |

Effects run post-commit. Subscribers never throw away errors; every failure is logged with correlation ID and no PII.

## Security, Privacy, and Compliance

- **Authorization:** feature gates plus record-level "own" checks derived server-side.
- **Tenant isolation:** every query filters by trusted `tenantId` + `organizationId`; a missing scope throws; each module ships a two-tenant leak test.
- **Sensitive data (RODO):** encryption map for PII and case text; no PII in logs, URLs, or event payloads (use IDs); EU-region processors only with DPA; data-subject export/erase command for experts and officials; audit log for case-card reads by backoffice.
- **Secrets:** env only, never committed; `.env` and `.mcp.json` excluded; rotate on leak.
- **Abuse and failures:** rate-limit search and booking endpoints; enumeration → 404 on foreign records; replay → idempotency keys; file uploads: type/size allow-list and AV scan hook (Q-007); stale writes → 409.
- **Supply chain:** `yarn.lock` committed, dependency changes need approval, `yarn npm audit` in CI, Dependabot/Renovate weekly.

## Part B — Engineering and Coding Standards

### Process

| Area | Standard |
|---|---|
| Spec gate | New capability, schema, or contract → spec first (`AGENTS.md`); bug/refactor → direct |
| Branching | Trunk-based; short-lived `feat/…` and `fix/…` branches; PR into `main`; squash merge; **no direct pushes to `main`** |
| Commits | Conventional Commits; each task's first commit creates `.ai/runs/{date}-{slug}.md` and appends per commit |
| CI (new) | GitHub Actions on every PR: `yarn install --immutable`, `generate`, `typecheck`, `lint`, `ds:check`, `test`, `build`; integration job `yarn test:integration:ephemeral` (required before merge on Phase 2+) |
| Review | 1 human approval + `om-auto-review-pr`/`om-code-review`; `CODEOWNERS` for `src/modules/b2g_billing/**` and `hour_quotas/**` (financial) |
| Definition of done | Gates green, tests for each acceptance ID, migration generated *and reviewed*, i18n in all locales, a11y/states verified, run log updated, spec status updated |
| Migrations | `yarn db:generate`, review SQL, ask before applying; never edit shipped migrations; destructive changes need a two-step (expand → contract) plan |
| Releases | Tagged releases; staging with anonymized seed data; production deploy only from a green `main`; rollback = redeploy previous tag, plus forward-fix migration |

### Coding standards

1. **TypeScript:** `strict`; no `any` (lint error, escape hatch needs a comment); no non-null `!` on external data; exhaustive `switch` over unions with a `never` check (state machines).
2. **Module layout:** exactly the `b2g_clients` shape: `acl.ts`, `setup.ts`, `events.ts`, `data/{entities,validators}.ts`, `commands/`, `api/`, `backend/`, `components/`, `lib/`, `i18n/`, `migrations/`, `__tests__/`.
3. **Naming:** modules `snake_case` plural domain; tables `<module>_<entities>`; events `module.entity.action` (past tense); features `module.action`; commands `module.entities.verb`; files `kebab-case`; types `PascalCase`; no abbreviations except NIP/REGON/KSeF/JST.
4. **Validation:** one Zod schema per command input, reused by API and `CrudForm`; Polish identifiers (NIP/REGON/PESEL) via shared validators with checksum tests.
5. **Writes:** only through undoable commands; never mutate entities from API handlers or components.
6. **Cross-module:** IDs, snapshots, events, enrichers, optional DI. Never ORM relations across modules; never import another module's `data/entities`.
7. **Pure domain core:** money, VAT, state machine, ledger math, slot generation live in side-effect-free `lib/` functions with exhaustive unit tests; commands orchestrate, they don't compute.
8. **Errors:** typed domain errors mapped to HTTP codes in one place; no swallowed `catch`; user messages localized.
9. **Logging:** structured, with correlation ID and tenant ID; never PII, never case text.
10. **UI:** platform primitives only; semantic tokens; no hard-coded colors or strings; `yarn ds:check` and `i18n:check-hardcoded` must pass.
11. **Dates and money:** never `new Date()` arithmetic for business dates (use `date-fns-tz` helpers) and never JS `number` math on money (use `Money`).
12. **Generated files:** never edit `.mercato/generated/**`; run `yarn generate` after discovery changes.

## Part C — Domain Design Patterns

| Pattern | Where | Rule |
|---|---|---|
| Command + undo | all writes | Undo restores prior state *or* is explicitly declared non-undoable (issued invoices, ledger settle) with a compensating command |
| Value object (`Money`) | `b2g_billing/lib/money.ts` | Immutable; `add/sub/mulBp/allocate`; rounding half-up at line level, one rounding step per line, totals are sums of rounded lines |
| Pure decision function (`decideVat`) | `b2g_billing/lib/vat.ts` | Input is explicit (declaration, date, service type); output includes rate **and** legal-basis text; table-driven tests |
| State machine | `consultations/lib/booking-state.ts` | Transition table as data; one `canTransition`; used by API, UI, and tests |
| Append-only ledger | `hour_quotas` | Balance is derived; idempotent writes; reconciliation job compares derived vs cached balance |
| Snapshot | orders, invoices, bookings | Copy legal fields at creation; store `source_id` + `source_version` |
| Saga via events | booking ↔ ledger ↔ billing | Each step idempotent with a compensating event; state visible to users (`pending`) |
| Outbox-style post-commit effects | notifications, emails | Emit after commit; subscriber retries; never in the transaction |
| Slot generation | `experts/lib/slots.ts` | Pure: rules + blocks + buffers + existing bookings → slots; DB exclusion constraint is the final arbiter |
| Anti-corruption for KSeF | `b2g_billing/lib/fa3-mapper.ts` | Map internal invoice → FA(3)-shaped DTO; validate against the schema in tests; no network code in MVP |
| Feature flags | `OM_*` env + module enablement | Optional modules degrade gracefully when disabled |

## Integration Coverage

| Test ID | Level | Setup | Actions | Assertions | Req |
|---|---|---|---|---|---|
| TEST-001 | CI | clean checkout | PR runs full ladder | all gates green; install is reproducible | REQ-002 |
| TEST-002 | unit | table of NIP/amount/date cases | `Money`, `decideVat`, due-date | grosze exact; 23↔zw per declaration; DST edge dates | REQ-004 |
| TEST-003 | integration | two tenants | read/write across tenants | 404/403; zero leakage | REQ-008 |
| TEST-004 | integration | one expert, 20 concurrent bookings of one slot | parallel POSTs | exactly one succeeds; others 409 | REQ-005 |
| TEST-005 | integration | package of 10h | reserve/cancel/complete, replay events twice | balance correct; replay is a no-op | REQ-006 |
| TEST-006 | unit | state table | every (from,to) pair | only allowed pairs pass | REQ-005 |
| TEST-007 | integration | issued invoice, edited buyer | change buyer name | issued snapshot unchanged | REQ-007 |
| TEST-008 | unit | sample invoice | FA(3) mapper | output validates against schema | REQ-011 |
| TEST-009 | UI | roles | each journey with keyboard only, light/dark, narrow | states reachable; no a11y violations | REQ-003 |
| TEST-010 | security | PII fields | read raw DB rows, logs | ciphertext at rest; no PII in logs | REQ-008 |

## Implementation Phases

### Phase 0 — Baseline and CI

- **Depends on:** none
- **Outcome:** reproducible gates on every PR; unused surface reviewed.
- **Value:** stops regressions before money code exists.
- **Deliverables:** `.github/workflows/ci.yml`, `CODEOWNERS`, Renovate/Dependabot config, ADR-10 review list (approval requested before any `package.json` change), `docs` pointer from `AGENTS.md`.
- **Slices / commits:** CI (1–2), repo policy (1), ADR review (1).
- **Requirements closed:** REQ-001, REQ-002
- **Tests:** TEST-001
- **Validation:** CI run on a trial PR.
- **Exit gate:** CI green; branch protection enabled; written list of disabled modules.

### Phase 1.5 — Shared libraries and test oracles (before Phase 2 code)

- **Depends on:** Phase 0
- **Outcome:** pure-core libraries exist with tests, before modules consume them.
- **Deliverables:** `Money`, `decideVat`, due-date, booking state table, slot generator, FA(3) mapper skeleton, NIP/REGON validators (already in `b2g_clients`, extracted if reused).
- **Requirements closed:** REQ-003, REQ-004, REQ-005 (core), REQ-011
- **Tests:** TEST-002, TEST-006, TEST-008
- **Validation:** `yarn test`, `yarn typecheck`
- **Exit gate:** 100% branch coverage on the pure libs; property tests for `Money.allocate`.

### Phases 2–4 — as in the MVP plan, each adopting this standard

- **Phase 2 (`consultations`)**: booking, exclusion constraint, case card. Tests: TEST-004, TEST-003, TEST-009.
- **Phase 3 (`hour_quotas`)**: ledger and saga. Tests: TEST-005, TEST-003.
- **Phase 4 (`b2g_billing`)**: orders, VAT, snapshots, settlements, KSeF-ready data. Tests: TEST-007, TEST-010.

Each phase's section in the MVP spec must be expanded to the full template before coding, and may start only after the prior exit gate passes.

## Requirement Traceability

| Requirement | Surface / journey | Contract | Phase | Tests | Acceptance |
|---|---|---|---|---|---|
| REQ-001 | ADR table | — | 0 | TEST-001 | AC-001 |
| REQ-002 | CI | workflow | 0 | TEST-001 | AC-001 |
| REQ-003 | all pages | lint/ds-check | 1.5 → all | TEST-009 | AC-002 |
| REQ-004 | J-002 | `Money`, `decideVat` | 1.5, 4 | TEST-002 | AC-003 |
| REQ-005 | J-001 | booking table + exclusion | 1.5, 2 | TEST-004, TEST-006 | AC-004 |
| REQ-006 | J-001/002 | ledger | 3 | TEST-005 | AC-005 |
| REQ-007 | J-002 | snapshots | 4 | TEST-007 | AC-006 |
| REQ-008 | all | encryption, scope | 2–4 | TEST-003, TEST-010 | AC-007 |
| REQ-009 | all | test pyramid | all | all | AC-008 |
| REQ-010 | ops | runbook | 0, 4 | — (review) | AC-009 |
| REQ-011 | J-002 | FA(3) mapper | 1.5, 4 | TEST-008 | AC-010 |

## Rollout, Migration, and Rollback

- Phase 0 is additive (CI/policy files). Rollback: delete workflow.
- Each module migration is generated, reviewed, and applied only with approval; `btree_gist` extension migration is separate and reversible.
- Staging with anonymized seed first; production backups (PITR, EU region) verified by a restore drill before Phase 4 goes live.
- Disabled modules are removed from `src/modules.ts` toggles first; dependency removal is a separate approved change.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Wrong VAT exemption applied | Tax liability for PCC | Pure function, explicit declaration, backoffice verification, legal review (Q-006) | Law changes; owner re-reviews yearly |
| Double-booking race | Expert double-booked | DB exclusion constraint + concurrency test | Low |
| Saga failure leaves hours reserved | Lost hours | Idempotent events, reconciliation job, alerting on dead letters | Brief inconsistency |
| Float/rounding drift | Invoice mismatches | Integer grosze, single rounding rule | Low |
| Tenant leak | Data breach | Scope fail-closed, mandatory leak test per module | Low |
| Too many installed packages | Attack surface, upgrade cost | ADR-10 review, audit in CI | Needs approval to prune |
| Platform 0.x upgrades | Breaking changes | Pin exact versions, upgrade audit skill, BC guide | Medium |
| KSeF schema/timeline change | Rework | Mapper isolated behind DTO | Low |
| No CI today | Silent regressions | Phase 0 | Closed after Phase 0 |

## Acceptance Criteria

- [ ] **AC-001** — Every PR runs the full ladder in CI and `main` is protected; ADR table is merged.
- [ ] **AC-002** — Lint, `ds:check`, `i18n:check-hardcoded` pass; no raw table/form/fetch in modules.
- [ ] **AC-003** — All VAT/amount/due-date cases in TEST-002 pass; no float arithmetic on money (lint rule or grep gate).
- [ ] **AC-004** — Of 20 concurrent bookings for one slot, exactly one succeeds.
- [ ] **AC-005** — Replaying any ledger event leaves the balance unchanged.
- [ ] **AC-006** — Issued invoice data is unaffected by later buyer edits.
- [ ] **AC-007** — Cross-tenant access returns no data; PII is encrypted at rest and absent from logs.
- [ ] **AC-008** — Each module has unit, command, API, and security tests mapped to requirements.
- [ ] **AC-009** — Backup/restore drill and runbook documented before production.
- [ ] **AC-010** — Sample invoice maps to an FA(3)-valid DTO.
- [ ] Every UI surface uses canonical components with all required states, in light and dark.

## Final Compliance Report

| Check | Status | Evidence |
|---|---|---|
| `AGENTS.md` and routed guides reviewed | pass | architecture, contracts, spec-delivery, backend-ui headings; MVP spec |
| Models, APIs, events, UI, tests consistent | pass (draft level) | traceability table |
| Journeys complete without catch-all phase | pass | J-001/J-002 → Phases 2–4 |
| Platform-native reuse first | pass | Reuse map |
| UI contracts name references/components | **fail** | Per-page contracts deferred to Phases 2–4 specs; no new page here |
| Phases have deps, tests, value, exit gates | pass | Phases 0, 1.5, 2–4 |

Verdict: **Blocked — Q-006 (legal verification) and per-page UI contracts for Phases 2–4 are unresolved.** The document remains `Draft`; Part A/B can be adopted now.

## Open Questions

| ID | Question | Owner | Blocking? | Resolution |
|---|---|---|---|---|
| Q-001 | Hosting region | requester | no | Any EU region (2026-11-28) |
| Q-002 | AI in product | requester | no | Dev workflow only (2026-11-28) |
| Q-003 | KSeF scope | requester | no | Data-ready only (2026-11-28) |
| Q-004 | Card payments | requester | no | Out of MVP (2026-11-28) |
| Q-005 | Spec structure | requester | no | One spec, three parts (default, 2026-11-28) |
| Q-006 | Legal confirmation of the 70% public-funds VAT exemption basis, statutory payment-term limits for public buyers, and invoice/case retention periods | PCC legal/accounting | **yes** (for Phase 4) | pending |
| Q-007 | Is virus scanning of case attachments required, and which hosting provider/cloud is chosen? | PCC IT | no | pending |
| Q-008 | May unused packages (Stripe, Akeneo, extra channels) be removed from `package.json`? | requester | no | pending (needs approval per `AGENTS.md`) |

## Changelog

| Date | Change |
|---|---|
| 2026-11-28 | Skeleton with Q1–Q5; answers received; full draft written |
