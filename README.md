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

The installer copies `template/` into the target. It never overwrites a file that already exists; it lists each skipped file so you can merge by hand. After the copy it runs setup: it probes the tree, runs candidate gate commands, writes only the commands that exit 0, drafts `## Surfaces` in `HARNESS.md`, and points `.github/workflows/gates.yml` at the detected package manager.

```sh
npx @forgekit.cloud/agent-harness --setup
npx @forgekit.cloud/agent-harness --no-setup
```

`--setup` reruns detection on an existing install. `--no-setup` copies files only.

It installs:

| Path | What it is |
| --- | --- |
| `HARNESS.md` | The loop, the gate, and your surfaces and contracts |
| `harness.config.json` | The gate commands |
| `.claude/agents/harness-*.md` | The three subagents |
| `scripts/verify-gates.mjs` | The gate runner |
| `scripts/check-harness-ready.mjs`, `scripts/guard-harness-ready.mjs` | Fail closed and block product writes until gates, Surfaces, and Contracts are filled |
| `scripts/guard-gates-file.mjs`, `.claude/settings.json` | Claude Code hooks that block agents from writing `gates.json` and from editing product files before the harness is filled |
| `.github/workflows/gates.yml` | Re-runs the gates in CI; the authoritative verdict |
| `scripts/check-gate-loosening.mjs`, `scripts/gate-loosening/` | The CI guard, its tests and fixtures |
| `.github/workflows/gate-loosening.yml` | Runs the guard on every PR |

## Set up

Setup runs at the end of install. It looks for a `gate` script first, then lint, typecheck, check, test, `check:*`, `test:*`, and `build` / `build:*`. It also tries stack commands when the matching files exist: `ruff` / `pytest`, `cargo clippy` / `cargo test`, `go vet` / `go test`, `make test`, and `openclaw config validate`. A candidate becomes a gate only if it exits 0. If none pass, `gates` stays empty and `verify-gates.mjs` fails closed.

1. **Gate commands.** Read `harness.config.json`. Add or remove commands if setup missed the repo's real definition of done. Each entry is a shell command; all must exit 0 for a pass.

   ```json
   {
     "gates": ["npm run lint", "npx tsc --noEmit", "npm test"]
   }
   ```

   Any language works: `"ruff check ."`, `"cargo clippy -- -D warnings"`, `"go vet ./..."`.

2. **Surfaces.** Setup drafts `## Surfaces` from the live tree. Edit names and paths so they match how the project is actually split. The architect scopes each request against this list.

3. **Contracts.** Under `## Contracts`, confirm producer/consumer pairs (an API route and the client that calls it, a database writer and its readers). Setup lists candidates only. QA opens both sides of each pair the change touches. Delete the leftover `TODO:` line. `node scripts/check-harness-ready.mjs` stays failed, product writes stay blocked, and `verify-gates.mjs` fails closed until gates are non-empty and Surfaces and Contracts have no `TODO:`.

4. **Project rules.** Keep code style, layout and product rules in your own `AGENTS.md` (or `CLAUDE.md`). Setup points `HARNESS.md` at the rules file it finds, including `workspace/AGENTS.md`. Add a line there pointing feature work at `HARNESS.md`, for example:

   > Feature changes follow the loop in `HARNESS.md`. A one-file question skips it.

5. **Hook.** If the installer skipped `.claude/settings.json` because you already have one, merge its `PreToolUse` entry into yours by hand.

6. **Optional.** Add `"verify:gates": "node scripts/verify-gates.mjs"` to `package.json`, and add `_workspace/` to `.gitignore` if you don't want the handoff files committed.

7. **CI.** Setup rewrites the install step in `.github/workflows/gates.yml` when that file was copied by this install (`npm ci`, `pnpm install --frozen-lockfile`, `bun install --frozen-lockfile`, `yarn install --frozen-lockfile`, or no dependency install when there is no package manager). If the repo already had `gates.yml`, edit it by hand. Create a `gate-change-approved` label in the GitHub repo. Mark the `gates` and `gate-loosening` checks as required in branch protection, and add `scripts/gate-loosening/` and the workflow to `CODEOWNERS` so the guard itself can't be edited quietly.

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
| Harness | a command removed or changed in `harness.config.json`; the config deleted; `verify-gates.mjs`, `check-gate-loosening.mjs`, `guard-gates-file.mjs`, `check-harness-ready.mjs`, `guard-harness-ready.mjs` or either workflow edited |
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
3. **Local writes are blocked.** The `PreToolUse` hooks in `.claude/settings.json` reject `Write`/`Edit` on `gates.json`, any shell command that mentions it, and product writes while the harness is unfilled. Running `verify-gates.mjs` never names `gates.json`, so it is unaffected. Agents read the file with the Read tool.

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

Runs the detector tests, the installer, setup, and readiness tests, and the self-checks for the gate runner and the hooks.
