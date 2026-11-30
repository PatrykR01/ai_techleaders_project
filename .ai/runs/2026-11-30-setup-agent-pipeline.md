# Configure agent PR pipeline

Goal: Update `.ai/agentic.config.json` (agent-browser provider, CI-aligned validation gate) and generate SDLC.md, CODE_REVIEW.md, BACKWARD_COMPATIBILITY.md.
Spec: N/A
Status: in-progress

## Journal

### 2026-11-30

Set `browser.provider` to agent-browser (descriptor in `.ai/browsers/`), aligned validation commands with CI/AGENTS.md, added `dataModel`/`prototypes` paths. Generated the three process docs from the repo; AGENTS.md left untouched. Labels remain disabled.
