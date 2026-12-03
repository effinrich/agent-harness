import { lineOf, severityRank, violation } from "./utils.mjs"

function isStorybookPath(path) {
  const normalized = String(path).replaceAll("\\", "/")
  return (
    normalized.includes(".storybook/") ||
    normalized.includes("chromatic.config") ||
    /\.stories\.[cm]?[jt]sx?$/.test(normalized) ||
    normalized.endsWith("package.json")
  )
}

function a11yLevel(content) {
  const match =
    String(content).match(
      /\ba11y"?\s*:\s*\{[^}]*\btest"?\s*:\s*['"]?(error|warning|warn|todo|off)/,
    ) || String(content).match(/\ba11y\.test"?\s*:\s*['"]?(error|warning|warn|todo|off)/)
  return match ? match[1] : null
}

function maxDiffThreshold(content) {
  let max = null
  const re = /\bdiffThreshold"?\s*:\s*(\d*\.?\d+)/g
  let match = re.exec(content)
  while (match) {
    const value = Number(match[1])
    if (Number.isFinite(value) && (max === null || value > max)) max = value
    match = re.exec(content)
  }
  return max
}

export function checkStorybook(change) {
  const found = []
  const oldContent = change.oldContent ?? ""
  const newContent = change.newContent ?? ""
  const relevant = isStorybookPath(change.path) || /a11y|chromatic|disableSnapshot/.test(newContent)

  if (relevant) {
    const oldA11y = a11yLevel(oldContent)
    const newA11y = a11yLevel(newContent)
    if (oldA11y && newA11y && severityRank(newA11y) < severityRank(oldA11y)) {
      found.push(
        violation(
          change.path,
          lineOf(newContent, "test"),
          `a11y.test downgraded ${oldA11y} -> ${newA11y}`,
        ),
      )
    }

    const oldThreshold = maxDiffThreshold(oldContent)
    const newThreshold = maxDiffThreshold(newContent)
    if (oldThreshold !== null && newThreshold !== null && newThreshold > oldThreshold) {
      found.push(
        violation(
          change.path,
          lineOf(newContent, "diffThreshold"),
          `Chromatic diffThreshold raised ${oldThreshold} -> ${newThreshold}`,
        ),
      )
    }
  }

  for (const { line, text } of change.addedLines ?? []) {
    if (/\bdisableSnapshot"?\s*:\s*true\b/.test(text)) {
      found.push(violation(change.path, line, "disableSnapshot added"))
    }
    if (/\bexitZeroOnChanges"?\s*:\s*true\b/.test(text)) {
      found.push(violation(change.path, line, "exitZeroOnChanges added"))
    }
    if (/\bautoAcceptChanges"?\s*:\s*true\b/.test(text)) {
      found.push(violation(change.path, line, "autoAcceptChanges added"))
    }
  }
  return found
}
