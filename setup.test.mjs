import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { install } from "./install.mjs";
import {
  candidateCommands,
  detectPackageManager,
  draftSurfaces,
  isReplaceableGates,
  setup,
} from "./setup.mjs";

function tempRepo() {
  return mkdtempSync(join(tmpdir(), "harness-setup-"));
}

test("treats empty gates and the old Node defaults as replaceable", () => {
  assert.equal(isReplaceableGates([]), true);
  assert.equal(isReplaceableGates(["npm run lint", "npx tsc --noEmit"]), true);
  assert.equal(isReplaceableGates(["bun run gate"]), false);
});

test("detects the package manager from the lockfile", () => {
  const root = tempRepo();
  writeFileSync(join(root, "package.json"), "{}\n");
  writeFileSync(join(root, "bun.lock"), "\n");
  assert.equal(detectPackageManager(root), "bun");
});

test("prefers a gate script over lint and test", () => {
  const root = tempRepo();
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ scripts: { gate: "echo gate", lint: "echo lint", test: "echo test" } }),
  );
  writeFileSync(join(root, "package-lock.json"), "{}\n");
  assert.deepEqual(candidateCommands(root), ["npm run gate"]);
});

test("writes only commands that exit 0", () => {
  const root = tempRepo();
  install(root);
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      scripts: {
        lint: 'node -e "process.exit(0)"',
        test: 'node -e "process.exit(1)"',
      },
    }),
  );
  writeFileSync(join(root, "package-lock.json"), "{}\n");

  const report = setup(root, { copied: ["harness.config.json", "HARNESS.md", ".github/workflows/gates.yml"] });
  const config = JSON.parse(readFileSync(join(root, "harness.config.json"), "utf8"));

  assert.deepEqual(config.gates, ["npm run lint"]);
  assert.equal(report.failed.some((fail) => fail.command === "npm run test"), true);
});

test("keeps custom gates that are already in harness.config.json", () => {
  const root = tempRepo();
  install(root);
  writeFileSync(join(root, "harness.config.json"), `${JSON.stringify({ gates: ["bun run gate"] }, null, 2)}\n`);

  const report = setup(root, { skipped: ["harness.config.json"] });
  const config = JSON.parse(readFileSync(join(root, "harness.config.json"), "utf8"));

  assert.deepEqual(config.gates, ["bun run gate"]);
  assert.equal(report.wroteGates, false);
});

test("drafts surfaces and points rules at workspace/AGENTS.md", () => {
  const root = tempRepo();
  install(root);
  mkdirSync(join(root, "workspace"));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "workspace", "AGENTS.md"), "# rules\n");
  writeFileSync(join(root, "openclaw.json"), "{}\n");

  setup(root, {
    copied: ["harness.config.json", "HARNESS.md", ".github/workflows/gates.yml"],
    runCommand: (command) => ({ command, exitCode: command === "openclaw config validate" ? 0 : 1, timedOut: false, tail: "" }),
  });

  const harness = readFileSync(join(root, "HARNESS.md"), "utf8");
  assert.match(harness, /Project rules live in `workspace\/AGENTS.md`/);
  assert.match(harness, /workspace: `workspace\/`/);
  assert.match(harness, /src: `src\/`/);
  assert.doesNotMatch(harness, /TODO: list the parts/);
  assert.match(harness, /`openclaw.json`/);

  const workflow = readFileSync(join(root, ".github", "workflows", "gates.yml"), "utf8");
  assert.doesNotMatch(workflow, /npm ci/);
  assert.match(workflow, /node scripts\/verify-gates.mjs/);
});

test("rewrites CI install for bun", () => {
  const root = tempRepo();
  install(root);
  writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { lint: 'node -e "process.exit(0)"' } }));
  writeFileSync(join(root, "bun.lock"), "\n");

  setup(root, {
    copied: ["harness.config.json", "HARNESS.md", ".github/workflows/gates.yml"],
    runCommand: (command) => ({ command, exitCode: command === "bun run lint" ? 0 : 1, timedOut: false, tail: "" }),
  });
  const workflow = readFileSync(join(root, ".github", "workflows", "gates.yml"), "utf8");
  assert.match(workflow, /oven-sh\/setup-bun@v2/);
  assert.match(workflow, /bun install --frozen-lockfile/);
  const config = JSON.parse(readFileSync(join(root, "harness.config.json"), "utf8"));
  assert.deepEqual(config.gates, ["bun run lint"]);
});

test("does not rewrite a HARNESS.md the project already owned", () => {
  const root = tempRepo();
  writeFileSync(join(root, "HARNESS.md"), "mine\n");
  const { copied, skipped } = install(root);
  setup(root, {
    copied,
    skipped,
    runCommand: () => ({ command: "x", exitCode: 1, timedOut: false, tail: "" }),
  });
  assert.equal(readFileSync(join(root, "HARNESS.md"), "utf8"), "mine\n");
});

test("draftSurfaces skips harness and dependency dirs", () => {
  const root = tempRepo();
  mkdirSync(join(root, "src"));
  mkdirSync(join(root, "node_modules"));
  mkdirSync(join(root, ".git"));
  const lines = draftSurfaces(root);
  assert.equal(lines.includes("- src: `src/`"), true);
  assert.equal(lines.some((line) => line.includes("node_modules")), false);
});
