# Backward compatibility

This app builds on Open Mercato. Platform contract surfaces are governed by `.ai/guides/upstream/BACKWARD_COMPATIBILITY.md`; read it before changing any of them. This file lists what the **app itself** exposes and protects.

## Protected surfaces

| Surface | Where | Breaking change | Required path |
|---|---|---|---|
| HTTP routes & response shapes | `src/modules/*/api/**` | Removing/renaming a route, method, field or status; tightening input; changing `updatedAt`/conflict semantics | Add the new shape alongside the old; mark old `@deprecated`; keep for at least one minor release |
| Entities & DB schema | `src/modules/*/data/entities.ts`, `migrations/` | Dropping/renaming a table or column, changing type or nullability | Additive migrations only; two-step rename/drop across releases; never edit shipped migrations |
| Module / feature / ACL IDs | `acl.ts`, `index.ts`, `setup.ts` | Renaming a module ID or ACL feature | Keep old ID granting equivalent access; migrate role grants in `setup.ts` |
| Event IDs & payloads | `src/modules/*/events.ts` | Renaming an event, removing or retyping payload fields | Additive payload fields only; emit old event until removed |
| Extension IDs | entity/table/widget/injection/enricher IDs | Renaming IDs that other modules or tenants target | Alias the old ID during a deprecation window |
| i18n keys | `src/modules/*/i18n/*.json` | Removing keys still referenced | Keep until all references are gone |
| CLI / scripts | `yarn` scripts in `package.json`, `scripts/` | Renaming or changing semantics of a script used by CI | Keep old name as an alias; update `.github/workflows/ci.yml` in the same change |
| Config formats | `.ai/agentic.config.json`, env variables | Renaming keys/variables | Read both old and new during a deprecation window |

## Process

1. Identify the surface; if it is in the table, a spec under `.ai/specs/` with a "Migration & Backward Compatibility" section is required.
2. Deprecate first, bridge second, remove last; never remove in the same release.
3. Record migration notes in the PR description (and `UPGRADE_NOTES.md` if the repo adds one).
4. Reviewers (`om-code-review`) check diffs against this file; implementation skills warn when a change violates it.
