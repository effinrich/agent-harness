import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const TEMPLATE_GATES = ["npm run lint", "npx tsc --noEmit"];
export const COMMAND_TIMEOUT_MS = 600_000;

const SKIP_TOP = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  "out",
  "_workspace",
  "tmp",
  "temp",
  "media",
  "locks",
]);

const SKIP_SCRIPT = /(?:^|[:_-])(watch|dev|start|serve|preview|storybook)$/i;
const PREFERRED_SCRIPTS = ["lint", "typecheck", "type-check", "check", "test"];

export function isReplaceableGates(gates) {
  if (!Array.isArray(gates) || gates.length === 0) return true;
  return gates.length === TEMPLATE_GATES.length && gates.every((gate, i) => gate === TEMPLATE_GATES[i]);
}

export function detectPackageManager(root) {
  if (existsSync(join(root, "bun.lock")) || existsSync(join(root, "bun.lockb"))) return "bun";
  if (existsSync(join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(root, "yarn.lock"))) return "yarn";
  if (existsSync(join(root, "package-lock.json"))) return "npm";
  if (existsSync(join(root, "package.json"))) return "npm";
  return null;
}

export function runPrefix(pm) {
  if (pm === "bun") return "bun run";
  if (pm === "pnpm") return "pnpm run";
  if (pm === "yarn") return "yarn";
  return "npm run";
}

export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function scriptCommand(pm, name) {
  if (pm === "yarn") return `yarn ${name}`;
  return `${runPrefix(pm)} ${name}`;
}

function includeScript(name) {
  if (SKIP_SCRIPT.test(name)) return false;
  if (PREFERRED_SCRIPTS.includes(name)) return true;
  if (name.startsWith("check:") || name.startsWith("test:") || name.startsWith("build:")) return true;
  if (name === "build" || name === "gate") return true;
  return false;
}

export function candidateCommands(root) {
  const commands = [];
  const pm = detectPackageManager(root);
  const pkg = readJson(join(root, "package.json"));
  const scripts = pkg?.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};

  if (pm && typeof scripts.gate === "string") {
    commands.push(scriptCommand(pm, "gate"));
  } else if (pm) {
    for (const name of Object.keys(scripts)) {
      if (includeScript(name) && name !== "gate") commands.push(scriptCommand(pm, name));
    }
    const hasTypecheck = typeof scripts.typecheck === "string" || typeof scripts["type-check"] === "string";
    const tscBin = pm === "bun" ? "bunx tsc --noEmit" : pm === "pnpm" ? "pnpm exec tsc --noEmit" : "npx tsc --noEmit";
    if (!hasTypecheck && existsSync(join(root, "tsconfig.json"))) commands.push(tscBin);
  }

  if (existsSync(join(root, "pyproject.toml")) || existsSync(join(root, "requirements.txt")) || existsSync(join(root, "ruff.toml"))) {
    commands.push("ruff check .");
    commands.push("pytest");
  }
  if (existsSync(join(root, "Cargo.toml"))) {
    commands.push("cargo clippy -- -D warnings");
    commands.push("cargo test");
  }
  if (existsSync(join(root, "go.mod"))) {
    commands.push("go vet ./...");
    commands.push("go test ./...");
  }
  if (existsSync(join(root, "Makefile")) || existsSync(join(root, "makefile"))) {
    commands.push("make test");
  }
  if (existsSync(join(root, "openclaw.json"))) {
    commands.push("openclaw config validate");
  }

  return [...new Set(commands)];
}

export function runCommand(command, cwd, timeoutMs = COMMAND_TIMEOUT_MS) {
  const result = spawnSync(command, {
    cwd,
    shell: true,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
  });
  const timedOut = Boolean(result.error && (result.error.code === "ETIMEDOUT" || result.signal === "SIGTERM"));
  return {
    command,
    exitCode: timedOut ? 1 : (result.status ?? 1),
    timedOut,
    tail: `${result.stdout ?? ""}${result.stderr ?? ""}`.replace(/\s+$/, "").split("\n").slice(-8).join("\n"),
  };
}

export function findRulesFile(root) {
  for (const rel of ["AGENTS.md", "workspace/AGENTS.md", "CLAUDE.md", ".claude/CLAUDE.md"]) {
    if (existsSync(join(root, rel))) return rel;
  }
  return null;
}

export function draftSurfaces(root) {
  const lines = [];
  const rules = findRulesFile(root);
  if (rules) lines.push(`- rules: \`${rules}\``);

  let names = [];
  try {
    names = readdirSync(root);
  } catch {
    names = [];
  }

  for (const name of names.sort()) {
    if (name.startsWith(".") || SKIP_TOP.has(name)) continue;
    const path = join(root, name);
    let stat;
    try {
      stat = statSync(path);
    } catch {
      continue;
    }
    if (stat.isDirectory()) lines.push(`- ${name}: \`${name}/\``);
    else if (/\.(json|toml|yml|yaml|md)$/i.test(name) && name !== "HARNESS.md" && name !== "harness.config.json") {
      lines.push(`- ${name}: \`${name}\``);
    }
  }

  if (lines.length === 0) lines.push("- root: `.`");
  return lines;
}

export function draftContractCandidates(root) {
  const rows = [];
  if (existsSync(join(root, "openclaw.json"))) {
    rows.push("| Home config | `openclaw.json` | `openclaw config validate` |");
  }
  if (existsSync(join(root, "package.json"))) {
    rows.push("| Package scripts | `package.json` `scripts` | commands in `harness.config.json` `gates` |");
  }
  rows.push("| Harness gates | `harness.config.json` `gates` | `scripts/verify-gates.mjs` |");
  return rows;
}

export function gatesWorkflow({ packageManager, hasRequirements, hasPyproject }) {
  const lines = [
    "name: gates",
    "",
    "# The authoritative verdict. CI runs the gates itself and never reads a committed gates.json.",
    "on:",
    "  pull_request:",
    "",
    "permissions:",
    "  contents: read",
    "",
    "jobs:",
    "  gates:",
    "    name: gates",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - name: Checkout",
    "        uses: actions/checkout@v4",
    "      - name: Setup Node",
    "        uses: actions/setup-node@v4",
    "        with:",
    '          node-version: "22"',
  ];

  if (packageManager === "bun") {
    lines.push("      - name: Setup Bun", "        uses: oven-sh/setup-bun@v2");
    lines.push("      - name: Install dependencies", "        run: bun install --frozen-lockfile");
  } else if (packageManager === "pnpm") {
    lines.push("      - name: Enable Corepack", "        run: corepack enable");
    lines.push("      - name: Install dependencies", "        run: pnpm install --frozen-lockfile");
  } else if (packageManager === "yarn") {
    lines.push("      - name: Enable Corepack", "        run: corepack enable");
    lines.push("      - name: Install dependencies", "        run: yarn install --frozen-lockfile");
  } else if (packageManager === "npm") {
    lines.push("      - name: Install dependencies", "        run: npm ci");
  }

  if (hasRequirements || hasPyproject) {
    lines.push("      - name: Setup Python", "        uses: actions/setup-python@v5", "        with:", '          python-version: "3.12"');
    if (hasRequirements) {
      lines.push("      - name: Install Python dependencies", "        run: pip install -r requirements.txt");
    }
  }

  lines.push("      - name: Run gates", "        run: node scripts/verify-gates.mjs", "");
  return lines.join("\n");
}

export function isTemplateWorkflow(text) {
  return text.includes("run: npm ci") && text.includes("Edit for your stack");
}
