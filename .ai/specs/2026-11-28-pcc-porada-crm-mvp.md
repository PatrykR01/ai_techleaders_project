# PCC Porada CRM Overlay — MVP Implementation Plan

Status: In progress (Phase 1 implemented)
Owner: PCC Porada / AI TECHLEADERS
Source brief: `README.md` → "Kluczowe moduły funkcjonalne (Zakres MVP)"

> Delivery note: the requester explicitly asked for a short, concrete plan followed by
> immediate implementation of the first phase (2026-11-28). This file is that plan; it
> deliberately skips the full `SPEC-000-template.md` ceremony. Each later phase MUST
> expand its own section (data model, API contract, open questions) before coding.

## Architecture Decisions

- **Overlay, not fork.** Everything lives in app modules under `src/modules/<id>/`,
  registered with `enabledModules.push({ id, from: '@app' })` in `src/modules.ts`.
  No installed package is ejected or edited.
- **Separate app records, not `customers`.** The installed `customers` module is not
  enabled in this app, and Nabywca/Odbiorca are a distinct B2G invoicing hierarchy.
  They are owned by the app module `b2g_clients`.
- **Module boundaries.** Each module owns its own tables. Cross-module links are scalar
  UUIDs plus snapshots (for example, a booking stores `expert_id` + `recipient_id`), never ORM
  relations. Same-module links (Recipient → Buyer) are scalar `buyer_id` columns validated
  inside commands.
- **Scope.** Every row carries `tenant_id` + `organization_id` derived from the
  authenticated context. Request payloads never carry scope.
- **Writes.** All mutations go through registered, undoable commands (audit log, events,
  query index). CRUD routes use `makeCrudRoute` with `actions`. Editable rows expose
  `updatedAt`. The CRUD factory and `CrudForm` handle optimistic locking (409).
- **RBAC.** Features are declared per module in `acl.ts`. Three app roles are seeded
  idempotently by `b2g_clients/setup.ts`: `b2g_official` (Urzędnik), `expert`
  (Ekspert/Prelegent), and `pcc_backoffice` (Backoffice/Admin PCC). Pages and APIs gate
  on features only, never on role names.

## Phases

### Phase 1 — B2G institutional clients + Expert profiles + RBAC  ✅ implemented

Modules: `b2g_clients`, `experts`.

| Entity (ID) | Table | Key fields |
|---|---|---|
| `b2g_clients:buyer` (Nabywca) | `b2g_clients_buyers` | name, NIP (checksum-validated, unique per org), REGON, address, email, phone, is_active, notes |
| `b2g_clients:recipient` (Odbiorca) | `b2g_clients_recipients` | buyer_id → buyer (same module), name, kind (`office`/`social_welfare`/`school`/`culture`/`other`), REGON, address, email, phone, is_active, notes |
| `experts:expert` | `experts_experts` | display_name, academic_title, email + phone (encrypted PII), bio, is_active |
| `experts:expert_specialization` | `experts_expert_specializations` | expert_id, code (`kpa`/`public_procurement`/`local_taxes`/`education`/`hr_payroll_jst`); the filterable specialization index |

Deliverables:
- Entities, validators, encryption map, migrations + snapshots per module.
- Commands `b2g_clients.buyers.{create,update,delete}`,
  `b2g_clients.recipients.{create,update,delete}`, and `experts.experts.{create,update,delete}`,
  all undoable with audit snapshots and CRUD events.
- Invariants: a recipient must reference an active buyer in the same scope; a buyer with
  live recipients cannot be deleted (409); a NIP is unique per organization (409).
- CRUD APIs `/api/b2g_clients/buyers`, `/api/b2g_clients/recipients`, and
  `/api/experts/experts`, with OpenAPI docs and list filters (search, active flag, buyer,
  kind, specialization).
- Backend pages: `/backend/b2g/buyers`, `/backend/b2g/recipients`, and `/backend/experts`
  (list, create, edit, delete), with pl/en/de/es/ko translations.
- ACL features + default grants + custom roles.

Completion criteria:
- [x] `yarn generate` registers both modules, their routes, pages, entities, and events.
- [x] `yarn db:generate` emits migrations that touch only the new tables (reviewed; not applied).
- [x] `yarn typecheck`, `yarn lint`, and `yarn test` pass; unit tests cover the NIP/REGON validators,
      schemas, and domain helpers.
- [ ] Migrations applied and API/UI exercised end-to-end against a real database
      (pending explicit approval to run `yarn db:migrate`).

### Phase 2 — Expert catalog, availability & Case Card booking

Module: `consultations` (+ `experts` additions).
- `experts:availability_rule` (weekly slots), `experts:availability_block` (time-offs),
  and a per-expert buffer between meetings.
- `consultations:booking`: expert_id, recipient_id, buyer_id snapshot, booked_by_user_id,
  starts_at/ends_at, status `pending → confirmed → completed | cancelled | no_show`.
- `consultations:case_card` (Karta Kazusu): facts description, legal acts, and attachments
  through the installed `attachments` module (scalar IDs), visible to the assigned expert
  before the session.
- `b2g_clients:recipient_member` links an auth user (Urzędnik) to a recipient. This is the
  trusted source of "which institution am I booking for".
- Slot engine: overlap and buffer validation inside an atomic command (no double booking).
- Completion: booking commands are concurrency-safe (an integration test races two bookings), the
  expert only sees their own bookings, and the official only sees their recipient's bookings.

### Phase 3 — Institutional hour quotas (Portfel godzinowy)

Module: `hour_quotas`.
- `hour_quotas:package` per buyer or recipient: total minutes, valid_from/valid_to, and source
  order reference.
- `hour_quotas:ledger_entry`, append-only: `reserve` (booking pending/confirmed),
  `release` (cancelled), and `settle` (completed). Idempotent per (booking_id, kind).
- Subscribers on `consultations.booking.*` events. A mutation guard blocks a booking
  when available minutes are below the slot length.
- Completion: the balance equals the sum of the ledger in every scenario. Replayed events do not
  double-charge.

### Phase 4 — B2G checkout, VAT exemption & settlements

Module: `b2g_billing`.
- `b2g_billing:order`: buyer/recipient snapshot, payment terms (14/30 days after
  service), and status.
- `b2g_billing:vat_declaration`: a statement that the service is financed ≥70% from public
  funds. When the statement is valid, the VAT rate changes from `23` to `zw`, with a legal-basis text.
- Invoice export structure (KSeF-ready DTO, no live KSeF integration in MVP).
- Expert settlements from completed bookings (hourly/commission).
- Completion: deterministic VAT calculation tests, exact decimal money, and audit trail.

## Changelog

- 2026-11-28 — Plan created; Phase 1 implemented (`b2g_clients`, `experts`).
