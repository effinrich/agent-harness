import { COVERAGE_METRICS, FIXTURE_DIR, TEST_SKIP_RE, TEST_X_RE } from "./consts.mjs"
import { lineOf, parseJsonc, violation } from "./utils.mjs"

export function isTestFile(path) {
  const normalized = String(path).replaceAll("\\", "/")
  if (normalized.includes("/__snapshots__/")) return false
  return /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(normalized) || normalized.includes("/__tests__/")
}

function isFixturePath(path) {
  return String(path).replaceAll("\\", "/").includes(FIXTURE_DIR)
}

export function checkTestSkip(change) {
  if (isFixturePath(change.path)) return []
  const found = []
  for (const { line, text } of change.addedLines ?? []) {
    if (TEST_SKIP_RE.test(text)) {
      const kind = text.match(TEST_SKIP_RE)?.[0] ?? "skip"
      found.push(violation(change.path, line, `test ${kind} added`))
      continue
    }
    if (TEST_X_RE.test(text)) {
      const kind = text.match(TEST_X_RE)?.[1] ?? "xit"
      found.push(violation(change.path, line, `test ${kind} added`))
    }
  }
  return found
}

export function checkTestDeleted(change) {
  if (change.status !== "deleted") return []
  if (!isTestFile(change.path) && !isTestFile(change.oldPath)) return []
  return [violation(change.path, 1, "test file deleted")]
}

function walkThresholds(value, found, inCoverage) {
  if (!value || typeof value !== "object") return
  for (const [key, child] of Object.entries(value)) {
    const coverageContext = inCoverage || /coverage/i.test(key)
    if (coverageContext && COVERAGE_METRICS.includes(key) && typeof child === "number") {
      found[key] = Math.min(found[key] ?? Number.POSITIVE_INFINITY, child)
    }
    if (child && typeof child === "object") walkThresholds(child, found, coverageContext)
  }
}

function balancedObject(text, openIndex) {
  let depth = 0
  let quote = null
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (ch === "\\" && quote !== "`") {
        i++
        continue
      }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      continue
    }
    if (ch === "{") depth++
    else if (ch === "}") {
      depth--
      if (depth === 0) return text.slice(openIndex, i + 1)
    }
  }
  return null
}

function regexThresholds(content) {
  const found = {}
  const text = String(content)
  const keyRe = /(?:coverageThreshold|thresholds)\s*[:=]\s*\{/g
  for (const match of text.matchAll(keyRe)) {
    const block = balancedObject(text, match.index + match[0].length - 1)
    if (!block) continue
    for (const metric of COVERAGE_METRICS) {
      const metricRe = new RegExp(`${metric}\\s*:\\s*(\\d+(?:\\.\\d+)?)`, "g")
      for (const metricMatch of block.matchAll(metricRe)) {
        const value = Number(metricMatch[1])
        found[metric] = Math.min(found[metric] ?? Number.POSITIVE_INFINITY, value)
      }
    }
  }
  return found
}

export function extractThresholds(content) {
  const found = {}
  const json = parseJsonc(content)
  if (json) walkThresholds(json, found, false)
  if (Object.keys(found).length === 0) return regexThresholds(content)
  return found
}

function looksLikeCoverageConfig(path, oldContent, newContent) {
  if (/(?:vitest|jest|playwright)\.config\.[cm]?[jt]s$/.test(path)) return true
  if (path.endsWith("package.json") || /(^|\/)\.nycrc/.test(path)) return true
  return /coverageThreshold|\bthresholds\s*:/.test(`${oldContent}\n${newContent}`)
}

export function checkCoverage(change) {
  if (!looksLikeCoverageConfig(change.path, change.oldContent ?? "", change.newContent ?? "")) {
    return []
  }
  const oldThresholds = extractThresholds(change.oldContent ?? "")
  const newThresholds = extractThresholds(change.newContent ?? "")
  const found = []
  for (const metric of COVERAGE_METRICS) {
    const before = oldThresholds[metric]
    const after = newThresholds[metric]
    if (typeof before !== "number") continue
    if (typeof after !== "number") {
      found.push(violation(change.path, 1, `coverage threshold ${metric} removed`))
      continue
    }
    if (after < before) {
      found.push(
        violation(
          change.path,
          lineOf(change.newContent, metric),
          `coverage threshold ${metric} lowered ${before} -> ${after}`,
        ),
      )
    }
  }
  return found
}
