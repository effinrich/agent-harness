import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { install } from "./install.mjs";

test("copies the template and never overwrites an existing file", () => {
  const target = mkdtempSync(join(tmpdir(), "harness-"));
  mkdirSync(join(target, ".claude", "agents"), { recursive: true });
  writeFileSync(join(target, "HARNESS.md"), "mine\n");

  const { copied, skipped } = install(target);

  assert.deepEqual(skipped, ["HARNESS.md"]);
  assert.equal(readFileSync(join(target, "HARNESS.md"), "utf8"), "mine\n");
  for (const rel of [
    "harness.config.json",
    join("scripts", "verify-gates.mjs"),
    join("scripts", "check-gate-loosening.mjs"),
    join(".claude", "agents", "harness-qa.md"),
    join(".github", "workflows", "gate-loosening.yml"),
    join(".github", "workflows", "gates.yml"),
    join(".claude", "settings.json"),
    join("scripts", "guard-gates-file.mjs"),
    join("scripts", "check-harness-ready.mjs"),
    join("scripts", "guard-harness-ready.mjs"),
  ]) {
    assert.ok(copied.includes(rel), `missing ${rel}`);
  }
});

test("rejects a missing target", () => {
  assert.throws(() => install(join(tmpdir(), "does-not-exist-harness")), /does not exist/);
});
