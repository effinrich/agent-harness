import { isGeneratedIgnore, lineOf, severityLabel, severityRank, violation } from "./utils.mjs"

// shortcut: text heuristics, not evaluation. Flat configs are JS, so rules built at runtime
// (loops, imported objects) are invisible. Upgrade to loading the config if that becomes common.
const CONFIG_RE = /^(?:eslint\.config\.[cm]?[jt]s|\.eslintrc(?:\.(?:json|jsonc|js|cjs|yaml|yml))?)$/
const RULE_RE =
  /(["']?)((?:@[\w-]+\/)?[\w-]+(?:\/[\w-]+)*)\1\s*:\s*\[?\s*(["']?)(off|warn|error|[012])\3(?!\w)/g
const PRESET_RE =
  /eslint:[\w-]+|plugin:[\w@/.-]+|[\w$]+(?:\.[\w$]+)*\.configs(?:\.[\w$-]+|\[["'][\w/-]+["']\])+/g
const IGNORE_RE = /["']?(?:ignores|ignorePatterns)["']?\s*:\s*\[([^\]]*)\]|globalIgnores\(\s*\[([^\]]*)\]/g
const STRING_RE = /["']([^"']+)["']/g

function base(path) {
  return String(path ?? "").split("/").pop() ?? ""
}

export function isEslintConfig(path) {
  return CONFIG_RE.test(base(path))
}

// Weakest severity per rule: a rule that is "error" globally but "off" for some files counts as "off".
function ruleRanks(text) {
  const ranks = new Map()
  for (const match of text.matchAll(RULE_RE)) {
    const rank = severityRank(/^\d$/.test(match[4]) ? Number(match[4]) : match[4])
    ranks.set(match[2], Math.min(rank, ranks.get(match[2]) ?? 2))
  }
  return ranks
}

function presets(text) {
  return new Set(text.match(PRESET_RE) ?? [])
}

function ignores(text) {
  const found = new Set()
  for (const match of text.matchAll(IGNORE_RE)) {
    for (const str of (match[1] ?? match[2] ?? "").matchAll(STRING_RE)) found.add(str[1])
  }
  return found
}

function checkConfig(change) {
  if (change.status === "deleted") return [violation(change.path, 1, "eslint config deleted")]
  const oldText = change.oldContent ?? ""
  const newText = change.newContent ?? ""
  const found = []

  const oldRules = ruleRanks(oldText)
  const newRules = ruleRanks(newText)
  for (const [name, oldRank] of oldRules) {
    const newRank = newRules.get(name)
    if (newRank === undefined) {
      if (oldRank > 0) found.push(violation(change.path, 1, `eslint rule ${name} removed`))
    } else if (newRank < oldRank) {
      found.push(
        violation(
          change.path,
          lineOf(newText, name),
          `eslint rule ${name} downgraded ${severityLabel(oldRank)} -> ${severityLabel(newRank)}`,
        ),
      )
    }
  }
  for (const [name, rank] of newRules) {
    if (!oldRules.has(name) && rank === 0) {
      found.push(violation(change.path, lineOf(newText, name), `eslint rule ${name} set to off`))
    }
  }

  const newPresets = presets(newText)
  for (const preset of presets(oldText)) {
    if (!newPresets.has(preset)) found.push(violation(change.path, 1, `eslint preset ${preset} removed`))
  }

  const oldIgnores = ignores(oldText)
  for (const pattern of ignores(newText)) {
    if (!oldIgnores.has(pattern) && !isGeneratedIgnore(pattern)) {
      found.push(
        violation(change.path, lineOf(newText, pattern), `eslint ignore ${pattern} added (not a generated dir)`),
      )
    }
  }
  return found
}

function checkIgnoreFile(change) {
  return (change.addedLines ?? [])
    .map(({ line, text }) => ({ line, pattern: text.trim() }))
    .filter(({ pattern }) => pattern && !pattern.startsWith("#") && !pattern.startsWith("!"))
    .filter(({ pattern }) => !isGeneratedIgnore(pattern))
    .map(({ line, pattern }) => violation(change.path, line, `.eslintignore pattern ${pattern} added (not a generated dir)`))
}

export function checkEslint(change) {
  if (base(change.path) === ".eslintignore") return checkIgnoreFile(change)
  if (!isEslintConfig(change.path) && !isEslintConfig(change.oldPath)) return []
  return checkConfig(change)
}
