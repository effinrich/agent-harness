import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { resolve } from "node:path"

import { detect, formatViolations } from "./gate-loosening/detect.mjs"
import { hasApprovalLabel, readEvent } from "./gate-loosening/label.mjs"
import { parseDiff } from "./gate-loosening/parse-diff.mjs"

function git(args) {
  return spawnSync("git", args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 })
}

function resolveBase(argv, env) {
  const flag = argv.indexOf("--base")
  const named = flag >= 0 ? argv[flag + 1] : env.GITHUB_BASE_REF || "main"
  if (!named) throw new Error("missing base ref")
  const origin = `origin/${named}`
  if (git(["rev-parse", "--verify", origin]).status === 0) return origin
  if (git(["rev-parse", "--verify", named]).status === 0) return named
  throw new Error(`cannot resolve base ref ${named} (checkout with fetch-depth: 0)`)
}

function gitShow(rev, path) {
  const result = git(["show", `${rev}:${path}`])
  return result.status === 0 ? result.stdout : ""
}

function withGitContents(changes, base) {
  return changes.map((change) => ({
    ...change,
    oldContent: change.status === "added" ? "" : gitShow(base, change.oldPath),
    newContent: change.status === "deleted" ? "" : gitShow("HEAD", change.path),
  }))
}

export function run(argv = process.argv.slice(2), env = process.env) {
  const event = readEvent(env.GITHUB_EVENT_PATH)
  const approved = hasApprovalLabel(event)
  let base
  try {
    base = resolveBase(argv, env)
  } catch (error) {
    console.error(`gate-loosening: ${error.message}`)
    return 1
  }

  const diff = git(["diff", `${base}...HEAD`])
  if (diff.status !== 0) {
    console.error(diff.stderr || "gate-loosening: git diff failed")
    return 1
  }

  const violations = detect(withGitContents(parseDiff(diff.stdout), base))
  if (violations.length === 0) {
    console.log("gate-loosening: pass")
    return 0
  }

  const lines = formatViolations(violations)
  if (approved) {
    console.log(
      `gate-loosening: bypassed via label gate-change-approved (${violations.length} would fail)`,
    )
    for (const line of lines) console.log(`  ${line}`)
    return 0
  }

  console.error(`gate-loosening: fail (${violations.length})`)
  for (const line of lines) console.error(line)
  return 1
}

const isMain = resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1] ?? "")
if (isMain) process.exit(run())
