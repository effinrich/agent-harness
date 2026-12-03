# agent-harness

A small, project-agnostic harness for feature work with Claude Code subagents. It has three parts:

- **Loop**: `harness-architect` → `harness-implementer` → `harness-qa`, handing off through files in `_workspace/`.
- **Gate**: `scripts/verify-gates.mjs` runs the commands in `harness.config.json` and writes `_workspace/gates.json` from exit codes only. A change is done when that file says `pass`.
- **CI guard**: `.github/workflows/gate-loosening.yml` fails a pull request that weakens the gates instead of fixing the code, unless the PR has the `gate-change-approved` label.

The point is that "done" comes from commands, not from an agent saying so. Agents can't pass the gate by claiming success, can't pass CI by turning rules off, and can't fake the verdict file (see [Anti-forgery](#anti-forgery)).

Needs Node 22 or later. No dependencies. MIT licensed.

## Install

From the root of your repo:

```sh
npx @forgekit.cloud/agent-harness
```

Or pass a path: `npx @forgekit.cloud/agent-harness /path/to/your-repo`. From a clone, `node install.mjs <path>` does the same.

As an agent skill (Claude Code, Cursor, Codex and others), so the agent can install and run it for you:

```sh
npx skills add effinrich/agent-harness
```

The installer copies `template/` into the target. It never overwrites a file that already exists; it lists each skipped file so you can merge by hand.

It installs:

| Path | What it is |
| --- | --- |
| `HARNESS.md` | The loop, the gate, and your surfaces and contracts |
| `harness.config.json` | The gate commands |
| `.claude/agents/harness-*.md` | The three subagents |
| `scripts/verify-gates.mjs` | The gate runner |
| `scripts/guard-gates-file.mjs`, `.claude/settings.json` | Claude Code hook that blocks agents from writing `gates.json` |
| `.github/workflows/gates.yml` | Re-runs the gates in CI; the authoritative verdict |
| `scripts/check-gate-loosening.mjs`, `scripts/gate-loosening/` | The CI guard, its tests and fixtures |
| `.github/workflows/gate-loosening.yml` | Runs the guard on every PR |

## Set up

1. **Gate commands.** Edit `harness.config.json`. Each entry is a shell command; all must exit 0 for a pass.

   ```json
   {
     "gates": ["npm run lint", "npx tsc --noEmit", "npm test"]
   }
   ```

   Any language works: `"ruff check ."`, `"cargo clippy -- -D warnings"`, `"go vet ./..."`.

2. **Surfaces.** In `HARNESS.md` under `## Surfaces`, list the parts of the repo a change can touch and their root paths (for example web, native, API, data). The architect scopes each request against this list.

3. **Contracts.** Under `## Contracts`, list producer/consumer pairs (an API route and the client that calls it, a database writer and its readers). QA opens both sides of each pair the change touches.

4. **Project rules.** Keep code style, layout and product rules in your own `AGENTS.md` (or `CLAUDE.md`). The agents read it and hold none of those rules themselves. Add a line there pointing feature work at `HARNESS.md`, for example:

   > Feature changes follow the loop in `HARNESS.md`. A one-file question skips it.

5. **Hook.** If the installer skipped `.claude/settings.json` because you already have one, merge its `PreToolUse` entry into yours by hand.

6. **Optional.** Add `"verify:gates": "node scripts/verify-gates.mjs"` to `package.json`, and add `_workspace/` to `.gitignore` if you don't want the handoff files committed.

7. **CI.** In `.github/workflows/gates.yml`, change the `Install dependencies` step to your stack (`pnpm install --frozen-lockfile`, `bun install`, `pip install -r requirements.txt`...). Create a `gate-change-approved` label in the GitHub repo. Mark the `gates` and `gate-loosening` checks as required in branch protection, and add `scripts/gate-loosening/` and the workflow to `CODEOWNERS` so the guard itself can't be edited quietly.

## How the loop runs

Ask the main Claude Code session for a feature. It acts as the leader:

1. **Architect** (read-only) reads `AGENTS.md`, `HARNESS.md` and the tree, then returns a scope: intent, surfaces, files, contracts, acceptance checks, open questions. The leader saves it to `_workspace/01_architect_scope.md`.
2. **Implementer** edits only the scoped files and writes `_workspace/02_implementer_notes.md` (what changed, what it skipped, contracts touched). It never writes `gates.json` or claims a gate passed.
3. **QA** compares producer and consumer for each contract, runs `node scripts/verify-gates.mjs`, exercises the UI flow if UI changed, and writes `_workspace/03_qa_report.md` with a verdict and a fix list.
4. A failure goes back to the implementer once, then to QA again. After that the loop stops and reports the failure instead of retrying.

Models are set in each agent's frontmatter: Opus for architect and implementer, Sonnet for QA. Change them there.

## The gate

```sh
node scripts/verify-gates.mjs
```

Runs every command in order and writes `_workspace/gates.json`:

```json
{
  "writer": "scripts/verify-gates.mjs",
  "verdict": "pass",
  "startedAt": "...",
  "finishedAt": "...",
  "commands": [{ "command": "npm run lint", "exitCode": 0, "tail": "..." }]
}
```

The verdict is `pass` only if every command exited 0 and the number of results matches the config. The script exits 0 on pass and 1 on fail. `tail` holds the last 30 lines of output for debugging. `--self-check` runs its internal asserts.

## The CI guard

`scripts/check-gate-loosening.mjs` diffs the PR against its base branch and fails on any of these:

| Area | Fails when |
| --- | --- |
| oxlint (`.oxlintrc*`) | config deleted; category or plugin removed; rule removed, downgraded, or added as off; new `ignorePatterns` outside generated dirs |
| ESLint (`eslint.config.*`, `.eslintrc*`) | config deleted; rule removed, downgraded, or added as off; preset (`extends`, `*.configs.*`) removed; new `ignores`/`ignorePatterns` outside generated dirs |
| `.eslintignore` | a non-generated pattern added |
| tsconfig | a strict flag turned off |
| Inline | new `oxlint-disable`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` |
| Tests | new `.skip`, `.only`, `.todo`, `xit`/`xdescribe`/`xtest`; test file deleted |
| Coverage (vitest, jest, playwright configs) | threshold removed or lowered |
| Harness | a command removed or changed in `harness.config.json`; the config deleted; `verify-gates.mjs`, `check-gate-loosening.mjs`, `guard-gates-file.mjs` or either workflow edited |
| Storybook / Chromatic | `a11y.test` downgraded; `diffThreshold` raised; `exitZeroOnChanges` added |

"Generated dirs" (`node_modules`, `dist`, `build`, `coverage`, `.next`, and others) are listed in `scripts/gate-loosening/consts.mjs`; ignoring those is allowed.

To bypass for a deliberate change, add the `gate-change-approved` label to the PR. The check then passes and prints what it would have failed.

Run it locally against a branch:

```sh
node scripts/check-gate-loosening.mjs --base main
node --test scripts/gate-loosening/*.test.mjs
```

### Adding a detector

1. Add a module in `scripts/gate-loosening/` that exports `check<Name>(change)` and returns `violation(path, line, message)` items. A `change` has `path`, `oldPath`, `status`, `oldContent`, `newContent`, `addedLines` and `removedLines`.
2. Call it from `detect.mjs`.
3. Add a `fail-*.diff` and a `pass-*.diff` under `fixtures/` and a test in `detect.test.mjs`. Hunks must cover the whole file so old and new content can be rebuilt.

## Anti-forgery

`gates.json` is a report, not proof. Three layers stop an agent from faking a pass:

1. **CI is the verdict.** `gates.yml` runs the gate commands on a clean checkout and ignores any `gates.json` in the repo. A forged local file cannot make a PR green.
2. **The gate can't be weakened quietly.** The CI guard fails a PR that removes or edits a gate command or touches the gate scripts and workflows, unless a human adds `gate-change-approved`.
3. **Local writes are blocked.** The `PreToolUse` hook in `.claude/settings.json` rejects `Write`/`Edit` on `gates.json` and any shell command that mentions it. Running `verify-gates.mjs` never names the file, so it is unaffected. Agents read the file with the Read tool.

The hook matches strings, so a determined agent could obfuscate a path around it. That is acceptable because layer 1 never trusts the file. If you need the local verdict to be trustworthy, re-run `node scripts/verify-gates.mjs` yourself rather than reading the file.

## Known gaps

Fix each when a real repo hits it, with a fixture in `template/scripts/gate-loosening/fixtures/`.

- ESLint flat configs are read as text, not run. Rules built at runtime (loops, imported objects, spread from a shared package) are not seen.
- No Python gate detection (Ruff, mypy, pytest skips, coverage in `pyproject.toml`).
- The local hook is string matching (see [Anti-forgery](#anti-forgery)); CI is what's authoritative.

## Developing this repo

```sh
npm test
```

Runs the detector tests, the installer test, and the self-checks for the gate runner and the hook.
