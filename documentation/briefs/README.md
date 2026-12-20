# Work briefs

A brief is a short written hand-off for one bounded piece of pending work, so any coding agent or contributor can pick it up without the original conversation. Briefs are used for v1.x items and for work handed between agents.

A brief names what to build, which paths the work owns, which paths it must not touch, and the commands that prove it is done. The pull request that implements a brief deletes it.

## Template

```markdown
# Brief: <short title>

## Goal
What changes for the user or the codebase, in two or three sentences.

## Context
Links to the relevant sections of AGENTS.md, ROADMAP.md, and documentation pages. Safety rules that apply.

## Owned paths
Files and directories this work may create or edit.

## Do not touch
Protected areas and files owned by someone else.

## Acceptance commands
Commands that must pass, for example `npm run check` and `npm run test:ui`.

## Out of scope
What this brief deliberately leaves alone.
```
