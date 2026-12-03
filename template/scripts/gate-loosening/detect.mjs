import { FIXTURE_DIR } from "./consts.mjs"
import { checkEslint } from "./eslint.mjs"
import { checkHarness } from "./harness.mjs"
import { checkInline } from "./inline.mjs"
import { checkOxlint } from "./oxlint.mjs"
import { checkStorybook } from "./storybook.mjs"
import { checkCoverage, checkTestDeleted, checkTestSkip } from "./tests.mjs"
import { checkTsconfig } from "./tsconfig.mjs"

function isHarnessFixture(path) {
  return String(path).replaceAll("\\", "/").includes(FIXTURE_DIR)
}

export function detect(changes) {
  const violations = []
  for (const change of changes) {
    if (isHarnessFixture(change.path) || isHarnessFixture(change.oldPath)) continue
    violations.push(
      ...checkOxlint(change),
      ...checkEslint(change),
      ...checkHarness(change),
      ...checkTsconfig(change),
      ...checkInline(change),
      ...checkTestSkip(change),
      ...checkTestDeleted(change),
      ...checkCoverage(change),
      ...checkStorybook(change),
    )
  }
  return violations
}

export function formatViolations(violations) {
  return violations.map((item) => `${item.path}:${item.line}: ${item.message}`)
}
