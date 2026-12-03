#!/usr/bin/env node
import { cpSync, existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
  const target = process.argv[2] ?? ".";
  console.log(`installing into ${resolve(target)}`);
  const { copied, skipped } = install(target);
  console.log(`copied ${copied.length} files`);
  for (const rel of skipped) console.log(`skipped (exists): ${rel}`);
  console.log("next: edit harness.config.json gates and the TODO sections in HARNESS.md");
}
