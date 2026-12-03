import { readFileSync } from "node:fs"

import { APPROVAL_LABEL } from "./consts.mjs"

export function labelsFromEvent(event) {
  const labels = event?.pull_request?.labels ?? event?.issue?.labels ?? []
  if (!Array.isArray(labels)) return []
  return labels
    .map((label) => (typeof label === "string" ? label : label?.name))
    .filter((name) => typeof name === "string" && name.length > 0)
}

export function hasApprovalLabel(event) {
  return labelsFromEvent(event).includes(APPROVAL_LABEL)
}

export function readEvent(eventPath) {
  if (!eventPath) return null
  try {
    return JSON.parse(readFileSync(eventPath, "utf8"))
  } catch {
    return null
  }
}
