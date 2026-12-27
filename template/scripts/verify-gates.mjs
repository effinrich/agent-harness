import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readiness } from "./check-harness-ready.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = join(root, "harness.config.json");

// Gates are shell strings so `npm`, `bun`, `make`, `pytest` all resolve the same way on Windows and POSIX.
export function readGates(text) {
  const gates = JSON.parse(text).gates;
  if (!Array.isArray(gates) || gates.length === 0 || !gates.every((g) => typeof g === "string" && g.trim())) {
    throw new Error('harness.config.json needs "gates": a non-empty array of command strings');
  }
  return gates;
}

// Exit codes only. An agent can still forge gates.json; re-run this script to check.
export function verdictFrom(codes, expected) {
  if (codes.length !== expected) return "fail";
  return codes.every((code) => code === 0) ? "pass" : "fail";
}

function tail(text) {
  return text.replace(/\s+$/, "").split("\n").slice(-30).join("\n");
}

function selfCheck() {
  if (verdictFrom([0, 0, 0], 3) !== "pass") throw new Error("all zeros must pass");
  if (verdictFrom([0, 1, 0], 3) !== "fail") throw new Error("nonzero must fail");
  if (verdictFrom([0, 0], 3) !== "fail") throw new Error("short run must fail");
  if (readGates('{"gates":["npm test"]}')[0] !== "npm test") throw new Error("gates must parse");
  for (const bad of ['{"gates":[]}', '{"gates":[["npm"]]}', '{"gates":[""]}', "{}"]) {
    let threw = false;
    try {
      readGates(bad);
    } catch {
      threw = true;
    }
    if (!threw) throw new Error(`must reject ${bad}`);
  }
  console.log("self-check ok");
}

if (process.argv.includes("--self-check")) {
  selfCheck();
  process.exit(0);
}

if (!existsSync(CONFIG)) {
  console.error("verify-gates: missing harness.config.json at repo root");
  process.exit(1);
}

const ready = readiness(root);
if (!ready.ready) {
  for (const problem of ready.problems) console.error(`harness not ready: ${problem}`);
  const startedAt = new Date().toISOString();
  const report = {
    writer: "scripts/verify-gates.mjs",
    verdict: "fail",
    startedAt,
    finishedAt: new Date().toISOString(),
    commands: [
      {
        command: "node scripts/check-harness-ready.mjs",
        exitCode: 1,
        tail: ready.problems.join("\n"),
      },
    ],
  };
  const out = join(root, "_workspace", "gates.json");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  console.log("gates fail 1 wrote _workspace/gates.json");
  process.exit(1);
}

const gates = readGates(readFileSync(CONFIG, "utf8"));

const startedAt = new Date().toISOString();
const commands = gates.map((command) => {
  const result = spawnSync(command, { cwd: root, shell: true, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
  return {
    command,
    exitCode: result.status ?? 1,
    tail: tail(`${result.stdout ?? ""}${result.stderr ?? ""}`),
    ...(result.error ? { error: result.error.message } : {}),
  };
});
const report = {
  writer: "scripts/verify-gates.mjs",
  verdict: verdictFrom(
    commands.map((command) => command.exitCode),
    gates.length,
  ),
  startedAt,
  finishedAt: new Date().toISOString(),
  commands,
};
const out = join(root, "_workspace", "gates.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
console.log(`gates ${report.verdict} ${commands.map((command) => command.exitCode).join(" ")} wrote _workspace/gates.json`);
process.exit(report.verdict === "pass" ? 0 : 1);
