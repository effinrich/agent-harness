import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  candidateCommands,
  detectPackageManager,
  draftContractCandidates,
  draftSurfaces,
  findRulesFile,
  gatesWorkflow,
  isReplaceableGates,
  isTemplateWorkflow,
  readJson,
  runCommand,
} from "./setup-probe.mjs";

export {
  candidateCommands,
  detectPackageManager,
  draftSurfaces,
  isReplaceableGates,
} from "./setup-probe.mjs";

function posixRel(rel) {
  return String(rel).replaceAll("\\", "/");
}

function headingIndex(markdown, heading) {
  const marker = `## ${heading}`;
  if (markdown.startsWith(marker)) return 0;
  const at = markdown.indexOf(`\n${marker}`);
  return at < 0 ? -1 : at + 1;
}

function replaceSection(markdown, heading, body) {
  const start = headingIndex(markdown, heading);
  if (start < 0) return markdown;
  const after = markdown.indexOf("\n## ", start + 3);
  const end = after < 0 ? markdown.length : after + 1;
  return `${markdown.slice(0, start)}## ${heading}\n\n${body.trim()}\n\n${markdown.slice(end)}`;
}

function readGatesFile(root) {
  const path = join(root, "harness.config.json");
  if (!existsSync(path)) return { path, gates: [], missing: true };
  const parsed = readJson(path);
  return { path, gates: Array.isArray(parsed?.gates) ? parsed.gates : [], missing: false };
}

export function setup(target, options = {}) {
  const root = resolve(target);
  if (!existsSync(root)) throw new Error(`target does not exist: ${root}`);

  const copied = new Set((options.copied ?? []).map(posixRel));
  const skipped = new Set((options.skipped ?? []).map(posixRel));
  const run = options.runCommand ?? runCommand;
  const report = {
    root,
    candidates: [],
    passed: [],
    failed: [],
    wroteGates: false,
    wroteHarness: false,
    wroteWorkflow: false,
    rulesFile: findRulesFile(root),
    notes: [],
  };

  const current = readGatesFile(root);
  const canWriteGates = current.missing || isReplaceableGates(current.gates) || copied.has("harness.config.json");

  if (canWriteGates) {
    const candidates = candidateCommands(root);
    report.candidates = candidates;
    for (const command of candidates) {
      const result = run(command, root);
      if (result.exitCode === 0) report.passed.push(command);
      else report.failed.push({ command, exitCode: result.exitCode, timedOut: result.timedOut, tail: result.tail });
    }
    writeFileSync(current.path, `${JSON.stringify({ gates: report.passed }, null, 2)}\n`);
    report.wroteGates = true;
    if (report.passed.length === 0) {
      report.notes.push("no candidate gate exited 0; harness.config.json gates is empty and verify-gates will fail until a real command is added");
    }
  } else {
    report.passed = current.gates;
    report.notes.push("kept existing harness.config.json gates");
  }

  const harnessPath = join(root, "HARNESS.md");
  if (existsSync(harnessPath) && (!skipped.has("HARNESS.md") || readFileSync(harnessPath, "utf8").includes("TODO: list the parts"))) {
    let text = readFileSync(harnessPath, "utf8");
    const rules = report.rulesFile;
    if (rules) {
      text = text.replace(/Project rules live in `AGENTS\.md`\./, `Project rules live in \`${rules}\`.`);
    } else {
      text = text.replace(
        /Project rules live in `AGENTS\.md`\./,
        "Project rules live in the repo rules file when one exists (`AGENTS.md` or `CLAUDE.md`).",
      );
    }

    if (text.includes("TODO: list the parts")) {
      const surfaces = [
        "Draft from the live tree. Rename or drop entries so they match how this project is actually split.",
        "",
        ...draftSurfaces(root),
      ].join("\n");
      text = replaceSection(text, "Surfaces", surfaces);
      report.wroteHarness = true;
    }

    if (text.includes("TODO: list the producer/consumer pairs")) {
      const contracts = [
        "TODO: confirm the producer/consumer pairs QA must open side by side. Setup listed candidates only; delete any that are wrong.",
        "",
        "| Contract | Producer | Consumer |",
        "| --- | --- | --- |",
        ...draftContractCandidates(root),
      ].join("\n");
      text = replaceSection(text, "Contracts", contracts);
      report.wroteHarness = true;
    }

    writeFileSync(harnessPath, text.endsWith("\n") ? text : `${text}\n`);
  } else if (skipped.has("HARNESS.md")) {
    report.notes.push("kept existing HARNESS.md");
  }

  const workflowPath = join(root, ".github", "workflows", "gates.yml");
  const workflowText = existsSync(workflowPath) ? readFileSync(workflowPath, "utf8") : "";
  const canWriteWorkflow =
    existsSync(workflowPath) &&
    (copied.has(".github/workflows/gates.yml") || options.rewriteWorkflow || isTemplateWorkflow(workflowText));

  if (canWriteWorkflow) {
    const pm = detectPackageManager(root);
    if (pm === "npm" && !existsSync(join(root, "package-lock.json"))) {
      report.notes.push("package.json has no package-lock.json; CI still uses npm ci and will fail until a lockfile exists or the install step is edited");
    }
    writeFileSync(
      workflowPath,
      gatesWorkflow({
        packageManager: pm,
        hasRequirements: existsSync(join(root, "requirements.txt")),
        hasPyproject: existsSync(join(root, "pyproject.toml")),
      }),
    );
    report.wroteWorkflow = true;
  } else if (skipped.has(".github/workflows/gates.yml")) {
    report.notes.push("kept existing .github/workflows/gates.yml");
  }

  return report;
}

export function formatSetupReport(report) {
  const lines = [
    `setup ${report.root}`,
    `gates: ${report.passed.length > 0 ? report.passed.join(" | ") : "(none)"}`,
  ];
  if (report.failed.length > 0) {
    lines.push("candidates that did not pass:");
    for (const fail of report.failed) {
      lines.push(`- ${fail.command} (exit ${fail.exitCode}${fail.timedOut ? ", timed out" : ""})`);
    }
  }
  if (report.rulesFile) lines.push(`rules: ${report.rulesFile}`);
  for (const note of report.notes) lines.push(`note: ${note}`);
  lines.push("next: confirm ## Contracts in HARNESS.md, merge the Claude hook if .claude/settings.json was skipped, run node scripts/check-harness-ready.mjs, then run node scripts/verify-gates.mjs");
  return lines.join("\n");
}
