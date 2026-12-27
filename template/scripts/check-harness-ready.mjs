// Fail closed until harness.config.json and HARNESS.md are filled for this repo.
// Product writes stay blocked by guard-harness-ready.mjs until this check passes.
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE_GATES = ["npm run lint", "npx tsc --noEmit"];

export function repoRoot(fromUrl = import.meta.url) {
  return join(dirname(fileURLToPath(fromUrl)), "..");
}

function sectionBody(markdown, heading) {
  const start = markdown.indexOf(`## ${heading}`);
  if (start < 0) return "";
  const after = markdown.indexOf("\n## ", start + 3);
  return markdown.slice(start, after < 0 ? markdown.length : after);
}

function readGates(root) {
  const path = join(root, "harness.config.json");
  if (!existsSync(path)) return { error: "missing harness.config.json" };
  try {
    const gates = JSON.parse(readFileSync(path, "utf8")).gates;
    if (!Array.isArray(gates) || gates.length === 0 || !gates.every((g) => typeof g === "string" && g.trim())) {
      return { error: 'harness.config.json needs "gates": a non-empty array of command strings' };
    }
    return { gates };
  } catch {
    return { error: "harness.config.json is not valid JSON" };
  }
}

function leftoverTemplate(gates, root) {
  if (gates.length !== TEMPLATE_GATES.length || !gates.every((gate, i) => gate === TEMPLATE_GATES[i])) {
    return false;
  }
  return !existsSync(join(root, "package.json"));
}

function missingNodeScript(command, root) {
  const match = String(command).match(/^node\s+([^\s]+)/);
  if (!match) return null;
  const rel = match[1].replaceAll("\\", "/");
  if (rel.startsWith("-")) return null;
  return existsSync(join(root, rel)) ? null : rel;
}

export function readiness(root) {
  const problems = [];
  const { gates, error } = readGates(root);
  if (error) problems.push(error);
  if (gates) {
    if (leftoverTemplate(gates, root)) {
      problems.push("harness.config.json still has the Node template gates and this repo has no package.json");
    }
    for (const command of gates) {
      const missing = missingNodeScript(command, root);
      if (missing) problems.push(`gate names a missing file: ${missing}`);
    }
  }

  const harnessPath = join(root, "HARNESS.md");
  if (!existsSync(harnessPath)) {
    problems.push("missing HARNESS.md");
  } else {
    const text = readFileSync(harnessPath, "utf8");
    const surfaces = sectionBody(text, "Surfaces");
    const contracts = sectionBody(text, "Contracts");
    if (!surfaces) problems.push("HARNESS.md is missing ## Surfaces");
    else if (/TODO:/i.test(surfaces)) problems.push("HARNESS.md ## Surfaces still has a TODO");
    if (!contracts) problems.push("HARNESS.md is missing ## Contracts");
    else if (/TODO:/i.test(contracts)) problems.push("HARNESS.md ## Contracts still has a TODO");
  }

  return { ready: problems.length === 0, problems, gates: gates ?? [] };
}

function writeReadyTree(root) {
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

function selfCheck() {
  const empty = mkdtempSync(join(tmpdir(), "harness-ready-empty-"));
  const filled = mkdtempSync(join(tmpdir(), "harness-ready-filled-"));
  try {
    const unfilled = readiness(empty);
    if (unfilled.ready) throw new Error("empty repo must not be ready");
    writeReadyTree(filled);
    const ok = readiness(filled);
    if (!ok.ready) throw new Error(`filled fixture should be ready: ${ok.problems.join("; ")}`);
    writeFileSync(join(filled, "HARNESS.md"), "# Harness\n\n## Surfaces\n\nTODO: list\n\n## Contracts\n\n- x\n");
    if (readiness(filled).ready) throw new Error("TODO in Surfaces must fail");
  } finally {
    rmSync(empty, { recursive: true, force: true });
    rmSync(filled, { recursive: true, force: true });
  }
  console.log("self-check ok");
}

function isMain() {
  const invoked = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : "";
  return realpathSync(fileURLToPath(import.meta.url)) === invoked;
}

if (isMain()) {
  if (process.argv.includes("--self-check")) {
    selfCheck();
    process.exit(0);
  }
  const result = readiness(repoRoot());
  if (!result.ready) {
    for (const problem of result.problems) console.error(`harness not ready: ${problem}`);
    process.exit(1);
  }
  console.log("harness ready");
}
