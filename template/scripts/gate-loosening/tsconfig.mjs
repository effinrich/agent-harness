import { IMPLIED_BY_STRICT, STRICT_FLAGS } from "./consts.mjs"
import { lineOf, parseJsonc, violation } from "./utils.mjs"

export function isTsconfig(path) {
  const base = String(path).split("/").pop() ?? ""
  return base === "tsconfig.json" || /^tsconfig\..+\.json$/.test(base)
}

function isStrictOn(compilerOptions, flag) {
  const value = compilerOptions[flag]
  if (value === true) return true
  if (value === false) return false
  if (flag === "strict") return false
  return IMPLIED_BY_STRICT.has(flag) && compilerOptions.strict === true
}

export function checkTsconfig(change) {
  if (!isTsconfig(change.path) && !isTsconfig(change.oldPath)) return []
  if (change.status === "deleted") {
    return [violation(change.path, 1, "tsconfig deleted")]
  }
  const oldJson = parseJsonc(change.oldContent || "{}")
  const newJson = parseJsonc(change.newContent || "{}")
  if (!oldJson || !newJson) return []
  const oldOptions = oldJson.compilerOptions ?? {}
  const newOptions = newJson.compilerOptions ?? {}
  const found = []
  for (const flag of STRICT_FLAGS) {
    if (isStrictOn(oldOptions, flag) && !isStrictOn(newOptions, flag)) {
      found.push(
        violation(
          change.path,
          lineOf(change.newContent, flag) || lineOf(change.oldContent, `"${flag}"`),
          `tsconfig ${flag} turned off`,
        ),
      )
    }
  }
  return found
}
