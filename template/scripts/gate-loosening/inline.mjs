import { FIXTURE_DIR, INLINE_RE } from "./consts.mjs"
import { violation } from "./utils.mjs"

function isFixturePath(path) {
  return String(path).replaceAll("\\", "/").includes(FIXTURE_DIR)
}

export function checkInline(change) {
  if (isFixturePath(change.path)) return []
  const found = []
  for (const { line, text } of change.addedLines ?? []) {
    const match = text.match(INLINE_RE)
    if (!match) continue
    found.push(violation(change.path, line, `inline disable added (${match[1]})`))
  }
  return found
}
