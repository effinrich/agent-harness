import { GENERATED_IGNORE_DIRS } from "./consts.mjs"

export function lineOf(content, needle) {
  if (!content) return 1
  const index = content.split("\n").findIndex((line) => line.includes(needle))
  return index === -1 ? 1 : index + 1
}

export function parseJsonc(text) {
  if (!text || !String(text).trim()) return null
  try {
    return JSON.parse(text)
  } catch {
    try {
      const stripped = String(text)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/,\s*([}\]])/g, "$1")
      return JSON.parse(stripped)
    } catch {
      return null
    }
  }
}

export function severityRank(value) {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === 0 || raw === false || raw === "off") return 0
  if (raw === 1 || raw === "warn" || raw === "warning" || raw === "todo") return 1
  if (raw === 2 || raw === true || raw === "error" || raw === "on") return 2
  if (typeof raw === "string") {
    const lower = raw.toLowerCase()
    if (lower === "off") return 0
    if (lower === "warn" || lower === "warning" || lower === "todo") return 1
    if (lower === "error") return 2
  }
  return 2
}

export function severityLabel(value) {
  const rank = severityRank(value)
  if (rank === 0) return "off"
  if (rank === 1) return "warn"
  return "error"
}

export function isGeneratedIgnore(pattern) {
  const trimmed = String(pattern).trim()
  const body = trimmed.startsWith("!") ? trimmed.slice(1) : trimmed
  const normalized = body.replaceAll("\\", "/").replace(/^\.\//, "")
  return GENERATED_IGNORE_DIRS.some((dir) => {
    const escaped = dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const re = new RegExp(`(?:^|/)${escaped}(?:/|$|\\*\\*)`)
    return normalized === dir || re.test(normalized)
  })
}

export function splitLines(text) {
  if (!text) return []
  const lines = String(text).split("\n")
  if (lines[lines.length - 1] === "") lines.pop()
  return lines
}

export function toUnifiedDiff(path, oldText, newText) {
  const oldLines = splitLines(oldText)
  const newLines = splitLines(newText)
  if (oldLines.length === 0) {
    return [
      `diff --git a/${path} b/${path}`,
      "new file mode 100644",
      "--- /dev/null",
      `+++ b/${path}`,
      `@@ -0,0 +1,${Math.max(newLines.length, 1)} @@`,
      ...newLines.map((line) => `+${line}`),
      "",
    ].join("\n")
  }
  if (newLines.length === 0) {
    return [
      `diff --git a/${path} b/${path}`,
      "deleted file mode 100644",
      `--- a/${path}`,
      "+++ /dev/null",
      `@@ -1,${oldLines.length} +0,0 @@`,
      ...oldLines.map((line) => `-${line}`),
      "",
    ].join("\n")
  }
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -1,${oldLines.length} +1,${newLines.length} @@`,
    ...oldLines.map((line) => `-${line}`),
    ...newLines.map((line) => `+${line}`),
    "",
  ].join("\n")
}

export function violation(path, line, message) {
  return { path, line: line || 1, message }
}
