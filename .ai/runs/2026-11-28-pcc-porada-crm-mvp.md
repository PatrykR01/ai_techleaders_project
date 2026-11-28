# PCC Porada CRM Overlay — MVP

Goal: Build the PCC Porada CRM MVP as Open Mercato app modules (B2G client hierarchy + RBAC,
experts & booking, hour quotas, B2G checkout/VAT), phase by phase, without restructuring the app.
Spec: .ai/specs/2026-11-28-pcc-porada-crm-mvp.md
Status: in-progress

## Journal

### 2026-11-28

Wrote the 4-phase plan and implemented Phase 1. It adds two new modules: `b2g_clients` (Nabywca/Odbiorca,
NIP/REGON validation, PCC roles) and `experts` (profiles, encrypted email/phone, specialization index).
Both are wired through undoable commands, `makeCrudRoute` + OpenAPI, and DataTable/CrudForm pages, with 5 locales.
Pitfall: a `defaultRaw` UUID PK is empty until flush, so the expert command assigns `randomUUID()`
up front before staging the child rows. Also added an encryption-map backfill to the new experts migration
for tenants that already exist. Gates: generate, typecheck, lint, ds:check, and test are green. Migrations
are generated but not applied (awaiting approval), so there is no end-to-end API/UI run yet. Next:
apply the migrations, smoke-test the APIs, then Phase 2 (`consultations`).
