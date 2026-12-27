# Harness

Project rules live in `AGENTS.md`. This file is the loop, the gate, the surfaces, and the contracts. Setup drafts Surfaces from the live tree; confirm Contracts before feature work.

## Loop

`harness-architect` → `harness-implementer` → `harness-qa`

Agent definitions: `.claude/agents/`. A one-file question skips the loop.

1. Architect writes `_workspace/01_architect_scope.md` (surfaces, files, acceptance). No product edits.
2. Implementer changes only those files and writes `_workspace/02_implementer_notes.md`.
3. QA compares producers and consumers, then runs the gate. Report: `_workspace/03_qa_report.md`.
4. A failed gate goes back to the implementer once, then QA again. Stop after that and report the fail.

## Gates

`node scripts/verify-gates.mjs`

Runs every command in `harness.config.json` `gates` and writes `_workspace/gates.json`. The gates pass only when that file says `pass`. Do not write the file by hand; a hook blocks it, and CI (`.github/workflows/gates.yml`) re-runs the gates and is the real verdict.

Fill `harness.config.json` and confirm the Surfaces and Contracts sections before product edits. `node scripts/check-harness-ready.mjs` fails until those are filled. A hook blocks product writes until that check passes, and `verify-gates.mjs` fails closed on the same check.

CI: `.github/workflows/gate-loosening.yml` fails a PR that weakens lint (oxlint, ESLint), tsconfig, test or coverage settings, unless the PR carries the `gate-change-approved` label.

## Surfaces

TODO: list the parts of this repo a change can touch, with their root paths. Example:

- web: `src/`
- api: `app/api/`
- data: `src/services/`

## Contracts

TODO: list the producer/consumer pairs QA must open side by side. Example:

| Contract | Producer | Consumer |
| --- | --- | --- |
| Tasks API | `app/api/tasks+api.ts` | `src/services/api.ts` |

## Out

- A second loop. This file is the loop; `verify-gates.mjs` is the gate.
- Review writeups outside `_workspace/`. Evidence is the scope, the notes, the QA report, and `gates.json`.
