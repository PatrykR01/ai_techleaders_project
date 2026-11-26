# Task Run Journals — workspace-app

One append-only journal per task, tracking what an AI agent (or a human working with one) did across the life of that task, commit by commit.

## What belongs here

A running log of AI-assisted work on a single task: what was done, when, why, and what's left. This is operational history, not design documentation — specs (`.ai/specs/`) own the "what we decided to build"; runs own "what actually happened while building it."

## Naming convention

`{YYYY-MM-DD}-{slug}.md`

The date is the task's **start date** — it never changes. A task that spans several days or sessions keeps writing into the same file; never rename it or start a second file for a later session on the same task.

If the task implements a spec, reuse the spec's slug so the two files pair up, e.g. spec `.ai/specs/2026-03-01-inventory-module.md` ↔ run `.ai/runs/2026-03-01-inventory-module.md`.

## File structure

```markdown
# <Task title>

Goal: <1-3 sentences, what this task is trying to accomplish>
Spec: .ai/specs/2026-03-01-inventory-module.md   <!-- or "N/A" -->
Status: in-progress

## Journal

### 2026-03-01

Implemented the entity migration and command skeleton. Decided to reuse
the existing `Money` value object instead of a new currency type — simpler
and already covers the rounding edge cases. Next: wire the API route.

### 2026-03-02

Added the API route and ACL check. Hit a pitfall: the generated OpenAPI
schema silently dropped the optional field until `yarn generate` was rerun
after editing `entities.ts`. Tests + typecheck green. Remaining: UI form.
```

- Keep the header (title, Goal, Spec link, Status) at the top, and keep it current — update Goal/Status in place as the task evolves.
- `Status` is exactly `in-progress` or `done`. Only flip to `done` once the task is actually complete; this is the field automation and future sessions check first.
- Every commit appends one new entry (2-5 lines) at the **end** of the file: date, what that commit covers, any decision or pitfall worth remembering, and what's left. Never edit or delete earlier entries — the journal is append-only history.
- Write the entry before committing and include it in the same commit as the change it describes. Don't batch journal updates for later in the session.

## Workflow

1. **Starting a task**: create `.ai/runs/{YYYY-MM-DD}-{slug}.md` with the header as part of the task's first commit.
2. **Each subsequent commit**: append a journal entry to the same file, in the same commit.
3. **Resuming or taking over a task**: read the existing journal before doing anything else — it's the fastest way to pick up where the last session left off. Continue writing into the same file; do not start a new one.
4. **Finishing a task**: set `Status: done` in the header, as part of the final commit.
5. **A real lesson learned while working the task** (a bug fix, a non-obvious pitfall, a durable improvement worth remembering beyond this task) belongs in `.ai/lessons.md` / `.ai/lessons/`, not duplicated here — the run journal can link to it.
