# CI safety net
Status: done
Goals: fix CI (corepack, no yarn cache), scope 100% coverage to business logic, fix test typecheck errors.
- Removed setup-node yarn cache, added corepack enable; coverage scoped in jest.config.cjs; AGENTS.md rule updated.
- Fixed TS errors in src/app and src/components tests; lint/typecheck/coverage/build pass locally.
