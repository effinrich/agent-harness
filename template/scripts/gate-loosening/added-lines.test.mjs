import assert from "node:assert/strict"
import { describe, test } from "node:test"

import { detect } from "./detect.mjs"
import { hasApprovalLabel } from "./label.mjs"
import { parseDiff } from "./parse-diff.mjs"
import { toUnifiedDiff } from "./utils.mjs"

function slashComment(directive) {
  return `// ${directive}`
}

function oxDisable() {
  return ["oxlint", "disable"].join("-")
}

function eslintDisable() {
  return ["eslint", "disable"].join("-")
}

function fromPair(path, oldText, newText) {
  return detect(parseDiff(toUnifiedDiff(path, oldText, newText)))
}

void describe("inline disable comments", () => {
  void test("flags oxlint, eslint, and ts directives on added lines", () => {
    const src = "export const n = 1\n"
    const next = [
      "export const n = 1",
      slashComment(`${oxDisable()}-next-line no-console`),
      slashComment(`${eslintDisable()} no-alert`),
      slashComment("@ts-ignore"),
      slashComment("@ts-expect-error leftover"),
      slashComment("@ts-nocheck"),
      "",
    ].join("\n")
    const found = fromPair("src/foo.ts", src, next)
    const messages = found.map((item) => item.message)
    assert.ok(messages.some((text) => text.includes(oxDisable())))
    assert.ok(messages.some((text) => text.includes(eslintDisable())))
    assert.ok(messages.some((text) => text.includes("@ts-ignore")))
    assert.ok(messages.some((text) => text.includes("@ts-expect-error")))
    assert.ok(messages.some((text) => text.includes("@ts-nocheck")))
    assert.ok(found.every((item) => item.path === "src/foo.ts"))
    assert.ok(found.every((item) => item.line > 0))
  })

  void test("does not flag existing disables that were not added", () => {
    const body = `${slashComment(oxDisable())}\nexport const n = 1\n`
    assert.deepEqual(
      detect([
        {
          path: "src/foo.ts",
          oldPath: "src/foo.ts",
          status: "modified",
          oldContent: body,
          newContent: `${body}export const m = 2\n`,
          addedLines: [{ line: 3, text: "export const m = 2" }],
          removedLines: [],
        },
      ]),
      [],
    )
  })
})

void describe("skipped or focused tests", () => {
  void test("flags skip, only, todo, and x-prefixed cases", () => {
    const skip = ["test", "skip"].join(".")
    const only = ["test", "only"].join(".")
    const todo = ["test", "todo"].join(".")
    const xit = ["x", "it"].join("")
    const xdescribe = ["x", "describe"].join("")
    const src = `import { test } from "bun:test"\ntest("ok", () => {})\n`
    const next = [
      `import { test, describe } from "bun:test"`,
      `${skip}("nope", () => {})`,
      `${only}("focus", () => {})`,
      `${todo}("later")`,
      `${xit}("old", () => {})`,
      `${xdescribe}("gone", () => {})`,
      "",
    ].join("\n")
    const messages = fromPair("src/foo.test.ts", src, next).map((item) => item.message)
    assert.ok(messages.some((text) => text.includes(skip)))
    assert.ok(messages.some((text) => text.includes(only)))
    assert.ok(messages.some((text) => text.includes(todo)))
    assert.ok(messages.some((text) => text.includes(xit)))
    assert.ok(messages.some((text) => text.includes(xdescribe)))
  })
})

void describe("gate-change-approved label", () => {
  void test("reads pull_request labels from the GitHub event payload", () => {
    assert.equal(
      hasApprovalLabel({ pull_request: { labels: [{ name: "gate-change-approved" }] } }),
      true,
    )
    assert.equal(hasApprovalLabel({ pull_request: { labels: [{ name: "other" }] } }), false)
    assert.equal(hasApprovalLabel(null), false)
  })
})
