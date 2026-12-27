---
name: agent-harness
description: Install and run an architect → implementer → QA agent loop with an exit-code quality gate and a CI guard that fails PRs which loosen lint, type, test or coverage settings. Use when the user wants to add an agent harness, quality gates, or anti-gate-loosening CI to a repo, or asks to run a feature through the harness loop.
---

# agent-harness

Done is decided by commands, not by an agent saying so.

## Install into a repo

From the repo root:

```sh
npx @forgekit.cloud/agent-harness
```

It copies files in and never overwrites existing ones; it prints each skipped file. Install then runs setup: probe the tree, run candidate commands, write only gates that exit 0, draft `## Surfaces`, and match the CI install step to the lockfile.

Then:

1. Read `harness.config.json`. If setup missed the repo's real definition of done, add those commands. Do not invent scripts that are not in the tree.
2. Edit the drafted `## Surfaces` if the names are wrong. Confirm `## Contracts` in `HARNESS.md` from the live tree; setup lists candidates only. Delete every remaining `TODO:`.
3. If `.claude/settings.json` was skipped, merge its `PreToolUse` hooks into the existing file.
4. If `.github/workflows/gates.yml` was skipped, edit its install step for the repo's package manager.
5. Run `node scripts/check-harness-ready.mjs`. Do not edit product files until it prints `harness ready`.
6. Run `node scripts/verify-gates.mjs` and report the verdict and exit codes.

Rerun detection with `npx @forgekit.cloud/agent-harness --setup`. Copy only with `--no-setup`.

Tell the user to create the `gate-change-approved` label and mark the `gates` and `gate-loosening` checks required. Those are GitHub settings you should not change without asking.

## Run a feature through the loop

Follow `HARNESS.md` in the repo: `harness-architect` scopes, `harness-implementer` edits, `harness-qa` checks contracts and runs the gate. One fix round, then stop and report.

## Rules

- Never write `_workspace/gates.json`. Only `scripts/verify-gates.mjs` writes it; a hook blocks other writes.
- Never edit product files while `node scripts/check-harness-ready.mjs` fails. Fill `harness.config.json` and `HARNESS.md` first.
- Never weaken a gate (remove a command, disable a rule, skip a test, lower coverage) to make it pass. Fix the code. CI fails such PRs unless a human approves them.
- A skipped check is not a pass. Say what was skipped and why.

Full docs: <https://github.com/effinrich/agent-harness>
