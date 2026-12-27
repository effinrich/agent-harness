import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { describe, test } from "node:test"
import { fileURLToPath } from "node:url"

import { detect, formatViolations } from "./detect.mjs"
import { parseDiff } from "./parse-diff.mjs"
import { toUnifiedDiff } from "./utils.mjs"

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures")

function fromFixture(name) {
  const diff = readFileSync(join(fixtures, name), "utf8")
  return detect(parseDiff(diff))
}

function messages(violations) {
  return violations.map((item) => item.message)
}

void describe("gate-loosening fixtures that must fail", () => {
  void test("oxlint rule downgrade error -> warn/off", () => {
    const violations = fromFixture("fail-rule-downgrade.diff")
    assert.ok(
      messages(violations).some((text) => text.includes("no-console") && text.includes("downgraded")),
    )
    assert.ok(
      messages(violations).some((text) => text.includes("react/jsx-key") && text.includes("downgraded")),
    )
    for (const item of violations) {
      assert.equal(item.path, ".oxlintrc.json")
      assert.ok(item.line > 0)
    }
  })

  void test("oxlint rule removed", () => {
    const violations = fromFixture("fail-rule-removed.diff")
    assert.ok(messages(violations).includes("oxlint rule react/no-multi-comp removed"))
  })

  void test("new ignorePattern outside generated dirs", () => {
    const violations = fromFixture("fail-ignore-pattern.diff")
    assert.ok(messages(violations).some((text) => text.includes("src/**")))
  })

  void test("tsconfig strictness flags turned off", () => {
    const violations = fromFixture("fail-tsconfig-strict.diff")
    assert.ok(messages(violations).some((text) => text.includes("strict turned off")))
  })

  void test("coverage threshold lowered", () => {
    const violations = fromFixture("fail-coverage.diff")
    assert.ok(messages(violations).some((text) => text.includes("lines") && text.includes("80 -> 50")))
  })

  void test("nested coverageThreshold.global metrics are not truncated", () => {
    const oldText = "module.exports = { coverageThreshold: { global: { lines: 80, branches: 70 } } }\n"
    const newText = "module.exports = { coverageThreshold: { global: { lines: 50, branches: 70 } } }\n"
    const violations = detect(parseDiff(toUnifiedDiff("jest.config.js", oldText, newText)))
    assert.ok(messages(violations).some((text) => text.includes("lines") && text.includes("80 -> 50")))
  })

  void test("sibling nested coverage thresholds after the first closing brace are read", () => {
    const oldText =
      'module.exports = { coverageThreshold: { "./src/foo.js": { branches: 90 }, global: { lines: 80 } } }\n'
    const newText =
      'module.exports = { coverageThreshold: { "./src/foo.js": { branches: 90 }, global: { lines: 50 } } }\n'
    const violations = detect(parseDiff(toUnifiedDiff("jest.config.js", oldText, newText)))
    assert.ok(messages(violations).some((text) => text.includes("lines") && text.includes("80 -> 50")))
  })

  void test("a11y.test downgraded from error", () => {
    const violations = fromFixture("fail-a11y.diff")
    assert.ok(messages(violations).some((text) => text.includes("a11y.test downgraded")))
  })

  void test("Chromatic diffThreshold raised", () => {
    const violations = fromFixture("fail-diff-threshold.diff")
    assert.ok(messages(violations).some((text) => text.includes("diffThreshold raised")))
  })

  void test("disableSnapshot and chromatic auto-accept flags added", () => {
    const violations = fromFixture("fail-chromatic-flags.diff")
    assert.ok(messages(violations).includes("disableSnapshot added"))
    assert.ok(messages(violations).includes("exitZeroOnChanges added"))
    assert.ok(messages(violations).includes("autoAcceptChanges added"))
  })

  void test("test file deleted", () => {
    const violations = fromFixture("fail-test-deleted.diff")
    assert.ok(messages(violations).includes("test file deleted"))
    assert.match(formatViolations(violations)[0], /^src\/shared\/utils\/unknown\.test\.ts:1:/)
  })
})

void describe("gate-loosening fixtures that must pass", () => {
  void test("tightening an oxlint rule", () => {
    assert.deepEqual(fromFixture("pass-rule-tightened.diff"), [])
  })

  void test("generated ignorePattern is allowed", () => {
    assert.deepEqual(fromFixture("pass-generated-ignore.diff"), [])
  })

  void test("unrelated source change", () => {
    assert.deepEqual(fromFixture("pass-unrelated.diff"), [])
  })

  void test("empty diff", () => {
    assert.deepEqual(detect(parseDiff("")), [])
  })
})

void describe("eslint configs", () => {
  void test("flat config: downgrade, new off, preset removed, ignore added", () => {
    const found = messages(fromFixture("fail-eslint-flat.diff"))
    assert.deepEqual(found.sort(), [
      "eslint ignore src/legacy/** added (not a generated dir)",
      "eslint preset tseslint.configs.strict removed",
      "eslint rule eqeqeq set to off",
      "eslint rule no-console downgraded error -> warn",
    ])
  })

  void test("legacy .eslintrc.json: rule and extends removed", () => {
    const found = messages(fromFixture("fail-eslintrc-json.diff"))
    assert.ok(found.includes("eslint rule no-unused-vars removed"))
    assert.ok(found.includes("eslint preset plugin:react/recommended removed"))
  })

  void test(".eslintignore: source pattern added, comment ignored", () => {
    assert.deepEqual(messages(fromFixture("fail-eslintignore.diff")), [
      ".eslintignore pattern src/** added (not a generated dir)",
    ])
  })

  void test("tightened rules and a generated ignore pass", () => {
    assert.deepEqual(fromFixture("pass-eslint-tightened.diff"), [])
  })
})

void describe("harness gate config and runner", () => {
  void test("removing or weakening a gate command fails", () => {
    assert.deepEqual(messages(fromFixture("fail-harness-gate-removed.diff")).sort(), [
      "harness gate removed or changed: npm test",
      "harness gate removed or changed: npx tsc --noEmit",
    ])
  })

  void test("editing the gate runner fails", () => {
    assert.deepEqual(messages(fromFixture("fail-harness-runner.diff")), [
      "gate machinery scripts/verify-gates.mjs modified",
    ])
  })

  void test("adding a gate passes", () => {
    assert.deepEqual(fromFixture("pass-harness-gate-added.diff"), [])
  })
})
