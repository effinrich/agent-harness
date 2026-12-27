// Claude Code PreToolUse hook: block product writes until the harness is filled.
// shortcut: string matching on tool input, so an agent determined to obfuscate a path can slip past.
// CI still re-runs verify-gates.mjs, which also fails closed until the harness is ready.
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { readiness, repoRoot } from "./check-harness-ready.mjs";

const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit", "StrReplace", "Delete", "ApplyPatch"]);

const ALLOW_WHEN_BLOCKED = [
  "harness.config.json",
  "HARNESS.md",
  "AGENTS.md",
  "CLAUDE.md",
  "scripts/check-harness-ready.mjs",
  "scripts/guard-harness-ready.mjs",
  ".cursor/hooks.json",
  ".claude/settings.json",
];

function norm(path) {
  return String(path ?? "").replaceAll("\\", "/");
}

function relPath(root, path) {
  const raw = norm(path);
  if (!raw) return "";
  const abs = isAbsolute(path) ? resolve(path) : resolve(root, path);
  return norm(relative(root, abs));
}

function allowedPath(rel) {
  if (!rel || rel.startsWith("..")) return false;
  if (rel === "_workspace" || rel.startsWith("_workspace/")) return true;
  return ALLOW_WHEN_BLOCKED.includes(rel);
}

function toolName(event) {
  return String(event.tool_name ?? event.toolName ?? event.tool ?? "");
}

function toolInput(event) {
  return event.tool_input ?? event.toolInput ?? event.input ?? {};
}

function targetPath(input) {
  return input.file_path ?? input.path ?? input.notebook_path ?? input.target_notebook ?? "";
}

function shellCommand(event, input) {
  return String(event.command ?? input.command ?? "");
}

function shellWrites(command) {
  return /(?:^|[\s;|&])(?:>>?|Set-Content|Out-File|Add-Content|tee\b|ni\b|New-Item|Move-Item|Copy-Item|Remove-Item|del\b|rm\b|mv\b|cp\b)/i.test(
    command,
  );
}

function shellAllowed(command) {
  const text = command.trim();
  if (!text) return true;
  if (/^node\s+scripts\/(check-harness-ready|verify-gates|guard-harness-ready|guard-gates-file)\.mjs\b/.test(text)) {
    return true;
  }
  if (/^npx\s+@forgekit\.cloud\/agent-harness\b/.test(text)) return true;
  if (/^git\s+(status|diff|log|rev-parse|branch|show)\b/.test(text)) return true;
  if (/^(ls|dir|pwd|Get-ChildItem|Get-Content|Get-Location|type|cat)\b/i.test(text)) return true;
  return !shellWrites(text);
}

export function blockReason(event, root = repoRoot()) {
  const ready = readiness(root);
  if (ready.ready) return null;

  const tool = toolName(event);
  const input = toolInput(event);
  const problems = ready.problems.join("; ");
  const prefix = `Fill harness.config.json and HARNESS.md before writing product files. ${problems}`;

  if (WRITE_TOOLS.has(tool)) {
    const rel = relPath(root, targetPath(input));
    if (allowedPath(rel)) return null;
    return `${prefix}. Blocked ${tool || "write"} on ${rel || "(unknown path)"}.`;
  }

  if (tool === "Bash" || tool === "Shell" || event.command) {
    const command = shellCommand(event, input);
    if (shellAllowed(command)) return null;
    return `${prefix}. Blocked shell command until the harness is filled.`;
  }

  return null;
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
  const empty = mkdtempSync(join(tmpdir(), "harness-guard-empty-"));
  const filled = mkdtempSync(join(tmpdir(), "harness-guard-filled-"));
  try {
    const blocked = blockReason({ tool_name: "Write", tool_input: { file_path: "src/app.ts" } }, empty);
    if (!blocked) throw new Error("product write must be blocked when the harness is empty");
    const fill = blockReason({ tool_name: "Write", tool_input: { file_path: "HARNESS.md" } }, empty);
    if (fill) throw new Error("HARNESS.md must stay writable while filling the harness");
    const read = blockReason({ tool_name: "Read", tool_input: { file_path: "src/app.ts" } }, empty);
    if (read) throw new Error("reads must stay allowed while filling the harness");
    writeReadyTree(filled);
    const open = blockReason({ tool_name: "Write", tool_input: { file_path: "src/app.ts" } }, filled);
    if (open) throw new Error("product write must be allowed once the harness is ready");
  } finally {
    rmSync(empty, { recursive: true, force: true });
    rmSync(filled, { recursive: true, force: true });
  }
  console.log("self-check ok");
}

function emit(deny, reason, cursor) {
  if (cursor) {
    const body = deny ? { permission: "deny", user_message: reason, agent_message: reason } : { permission: "allow" };
    process.stdout.write(`${JSON.stringify(body)}\n`);
  } else if (deny) {
    console.error(reason);
  }
  process.exit(deny ? 2 : 0);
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

  let raw = "";
  try {
    raw = readFileSync(0, "utf8");
  } catch {
    process.exit(0);
  }

  if (!raw.trim()) process.exit(0);

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  const cursor = Boolean(event.hook_event_name || event.conversation_id || event.permission_mode || event.cwd);
  const reason = blockReason(event);
  emit(Boolean(reason), reason, cursor || process.env.CURSOR_TRACE_ID);
}
