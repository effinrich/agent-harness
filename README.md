# agent-harness

A small, project-agnostic harness for Claude Code feature work:

- **Loop**: `harness-architect` → `harness-implementer` → `harness-qa` subagents, handing off through files in `_workspace/`.
- **Gate**: `scripts/verify-gates.mjs` runs the commands in `harness.config.json` and writes `_workspace/gates.json` from exit codes only. Done means that file says `pass`.
- **CI guard**: `.github/workflows/gate-loosening.yml` fails a PR that weakens lint rules (oxlint, ESLint flat or legacy config, `.eslintignore`), tsconfig strict flags, inline disables, skipped or deleted tests, coverage thresholds, or Storybook/Chromatic checks, unless the PR has the `gate-change-approved` label.

Extracted from the hirameki-expo repo. Needs Node 22+.

## Install

```sh
node install.mjs /path/to/your-repo
```

It copies `template/` into the target and never overwrites an existing file. Skipped files are listed.

Then, in the target repo:

1. Set `gates` in `harness.config.json` to your lint, typecheck and test commands (shell strings).
2. Fill in `## Surfaces` and `## Contracts` in `HARNESS.md`.
3. Point your `AGENTS.md` or `CLAUDE.md` at `HARNESS.md` so the leader runs the loop for feature work.
4. Optional: add `"verify:gates": "node scripts/verify-gates.mjs"` to `package.json`.

## What stays project-specific

Rules about code style, layout and product voice go in the target's `AGENTS.md`. The agents read it; they hold none of those rules themselves.

## Test

```sh
npm test
```
