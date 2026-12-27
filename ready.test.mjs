import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { readiness } from "./template/scripts/check-harness-ready.mjs";
import { blockReason } from "./template/scripts/guard-harness-ready.mjs";

function tempRepo() {
  return mkdtempSync(join(tmpdir(), "harness-ready-"));
}

function writeFilled(root) {
  mkdirSync(join(root, "scripts"), { recursive: true });
  writeFileSync(join(root, "scripts", "ok.mjs"), "process.exit(0)\n");
  writeFileSync(join(root, "harness.config.json"), `${JSON.stringify({ gates: ["node scripts/ok.mjs"] }, null, 2)}\n`);
  writeFileSync(
    join(root, "HARNESS.md"),
    ["# Harness", "", "## Surfaces", "", "- src: `src/`", "", "## Contracts", "", "| Contract | Producer | Consumer |", "| --- | --- | --- |", "| ping | `src/a.ts` | `src/b.ts` |", ""].join(
      "\n",
    ),
  );
}

test("empty gates and leftover TODOs are not ready", () => {
  const root = tempRepo();
  writeFileSync(join(root, "harness.config.json"), `${JSON.stringify({ gates: [] }, null, 2)}\n`);
  writeFileSync(join(root, "HARNESS.md"), "# Harness\n\n## Surfaces\n\nTODO: list the parts\n\n## Contracts\n\nTODO: list the pairs\n");
  const result = readiness(root);
  assert.equal(result.ready, false);
  assert.ok(result.problems.some((problem) => problem.includes("non-empty array")));
  assert.ok(result.problems.some((problem) => problem.includes("Surfaces")));
  assert.ok(result.problems.some((problem) => problem.includes("Contracts")));
});

test("setup leftover Contracts TODO keeps the harness unready", () => {
  const root = tempRepo();
  writeFilled(root);
  writeFileSync(
    join(root, "HARNESS.md"),
    ["# Harness", "", "## Surfaces", "", "- src: `src/`", "", "## Contracts", "", "TODO: confirm the producer/consumer pairs", ""].join("\n"),
  );
  const result = readiness(root);
  assert.equal(result.ready, false);
  assert.ok(result.problems.some((problem) => problem.includes("Contracts")));
});

test("filled gates and confirmed docs are ready", () => {
  const root = tempRepo();
  writeFilled(root);
  assert.deepEqual(readiness(root), { ready: true, problems: [], gates: ["node scripts/ok.mjs"] });
});

test("product writes stay blocked until the harness is ready", () => {
  const root = tempRepo();
  writeFileSync(join(root, "harness.config.json"), `${JSON.stringify({ gates: [] }, null, 2)}\n`);
  writeFileSync(join(root, "HARNESS.md"), "# Harness\n\n## Surfaces\n\nTODO: list\n\n## Contracts\n\nTODO: list\n");
  assert.ok(blockReason({ tool_name: "Write", tool_input: { file_path: "src/app.ts" } }, root));
  assert.equal(blockReason({ tool_name: "Write", tool_input: { file_path: "harness.config.json" } }, root), null);
  assert.equal(blockReason({ tool_name: "Read", tool_input: { file_path: "src/app.ts" } }, root), null);
  writeFilled(root);
  assert.equal(blockReason({ tool_name: "Write", tool_input: { file_path: "src/app.ts" } }, root), null);
});
