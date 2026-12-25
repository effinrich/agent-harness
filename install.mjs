#!/usr/bin/env node
import { cpSync, existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { formatSetupReport, setup } from "./setup.mjs";

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "template");

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

// Never overwrites: an existing file in the target is the project's own and is reported, not replaced.
export function install(target) {
  const root = resolve(target);
  if (!existsSync(root)) throw new Error(`target does not exist: ${root}`);
  const copied = [];
  const skipped = [];
  for (const src of files(TEMPLATE)) {
    const rel = relative(TEMPLATE, src);
    const dest = join(root, rel);
    if (existsSync(dest)) {
      skipped.push(rel);
      continue;
    }
    cpSync(src, dest);
    copied.push(rel);
  }
  return { copied, skipped };
}

// realpath: npx runs the bin through a symlink in node_modules/.bin.
const invoked = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : "";
if (realpathSync(fileURLToPath(import.meta.url)) === invoked) {
  const args = process.argv.slice(2);
  const noSetup = args.includes("--no-setup");
  const setupOnly = args.includes("--setup");
  const target = args.find((arg) => !arg.startsWith("--")) ?? ".";
  const root = resolve(target);

  if (setupOnly) {
    const report = setup(root);
    console.log(formatSetupReport(report));
    process.exit(report.passed.length > 0 ? 0 : 1);
  }

  console.log(`installing into ${root}`);
  const { copied, skipped } = install(target);
  console.log(`copied ${copied.length} files`);
  for (const rel of skipped) console.log(`skipped (exists): ${rel}`);

  if (noSetup) {
    console.log("next: run node with --setup, or edit harness.config.json gates and HARNESS.md");
    process.exit(0);
  }

  const report = setup(root, { copied, skipped });
  console.log(formatSetupReport(report));
  process.exit(report.passed.length > 0 ? 0 : 1);
}
