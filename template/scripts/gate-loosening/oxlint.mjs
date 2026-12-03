import { isGeneratedIgnore, lineOf, parseJsonc, severityLabel, severityRank, violation } from "./utils.mjs"

export function isOxlintConfig(path) {
  const base = String(path).split("/").pop() ?? ""
  return base.startsWith(".oxlintrc")
}

function ruleMap(config) {
  const rules = config?.rules
  if (!rules || typeof rules !== "object" || Array.isArray(rules)) return {}
  return rules
}

function categoryMap(config) {
  const categories = config?.categories
  if (!categories || typeof categories !== "object") return {}
  return categories
}

export function checkOxlint(change) {
  if (!isOxlintConfig(change.path) && !isOxlintConfig(change.oldPath)) return []
  if (change.status === "deleted") {
    return [violation(change.path, 1, "oxlint config deleted")]
  }

  const oldJson = parseJsonc(change.oldContent || "{}") ?? {}
  const newJson = parseJsonc(change.newContent || "{}") ?? {}
  const found = []

  const oldCategories = categoryMap(oldJson)
  const newCategories = categoryMap(newJson)
  for (const [name, oldValue] of Object.entries(oldCategories)) {
    const newValue = newCategories[name]
    if (newValue === undefined) {
      found.push(violation(change.path, 1, `oxlint category ${name} removed`))
      continue
    }
    if (severityRank(newValue) < severityRank(oldValue)) {
      found.push(
        violation(
          change.path,
          lineOf(change.newContent, name),
          `oxlint category ${name} downgraded ${severityLabel(oldValue)} -> ${severityLabel(newValue)}`,
        ),
      )
    }
  }

  const oldPlugins = new Set(Array.isArray(oldJson.plugins) ? oldJson.plugins : [])
  const newPlugins = new Set(Array.isArray(newJson.plugins) ? newJson.plugins : [])
  for (const plugin of oldPlugins) {
    if (!newPlugins.has(plugin)) {
      found.push(violation(change.path, 1, `oxlint plugin ${plugin} removed`))
    }
  }

  const oldRules = ruleMap(oldJson)
  const newRules = ruleMap(newJson)
  for (const [name, oldValue] of Object.entries(oldRules)) {
    const newValue = newRules[name]
    if (newValue === undefined) {
      if (severityRank(oldValue) > 0) {
        found.push(violation(change.path, 1, `oxlint rule ${name} removed`))
      }
      continue
    }
    if (severityRank(newValue) < severityRank(oldValue)) {
      found.push(
        violation(
          change.path,
          lineOf(change.newContent, name),
          `oxlint rule ${name} downgraded ${severityLabel(oldValue)} -> ${severityLabel(newValue)}`,
        ),
      )
    }
  }
  for (const [name, newValue] of Object.entries(newRules)) {
    if (oldRules[name] === undefined && severityRank(newValue) === 0) {
      found.push(
        violation(change.path, lineOf(change.newContent, name), `oxlint rule ${name} set to off`),
      )
    }
  }

  const oldIgnore = new Set(Array.isArray(oldJson.ignorePatterns) ? oldJson.ignorePatterns : [])
  const newIgnore = Array.isArray(newJson.ignorePatterns) ? newJson.ignorePatterns : []
  for (const pattern of newIgnore) {
    if (!oldIgnore.has(pattern) && !isGeneratedIgnore(pattern)) {
      found.push(
        violation(
          change.path,
          lineOf(change.newContent, String(pattern)),
          `oxlint ignorePattern ${pattern} added (not a generated dir)`,
        ),
      )
    }
  }
  return found
}
