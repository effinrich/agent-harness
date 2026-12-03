export const APPROVAL_LABEL = "gate-change-approved"

export const GENERATED_IGNORE_DIRS = [
  "node_modules",
  "dist",
  ".output",
  ".tanstack",
  ".nitro",
  "storybook-static",
  "build",
  ".opencode",
  ".agents",
  ".github/skills",
  ".claude",
  "tools",
  ".expo",
  ".wrangler",
  "ios",
  "android",
  "web-build",
  "coverage",
  ".next",
  "out",
  "generated",
  "__generated__",
  ".turbo",
]

export const STRICT_FLAGS = [
  "strict",
  "alwaysStrict",
  "strictNullChecks",
  "strictFunctionTypes",
  "strictBindCallApply",
  "strictPropertyInitialization",
  "noImplicitAny",
  "noImplicitThis",
  "noImplicitReturns",
  "noImplicitOverride",
  "noFallthroughCasesInSwitch",
  "noUncheckedIndexedAccess",
  "noPropertyAccessFromIndexSignature",
  "exactOptionalPropertyTypes",
  "useUnknownInCatchVariables",
  "noUnusedLocals",
  "noUnusedParameters",
  "forceConsistentCasingInFileNames",
]

export const IMPLIED_BY_STRICT = new Set([
  "alwaysStrict",
  "strictNullChecks",
  "strictFunctionTypes",
  "strictBindCallApply",
  "strictPropertyInitialization",
  "noImplicitAny",
  "noImplicitThis",
  "useUnknownInCatchVariables",
])

export const COVERAGE_METRICS = ["branches", "functions", "lines", "statements"]

export const FIXTURE_DIR = "scripts/gate-loosening/fixtures/"

export const INLINE_RE =
  /(?:\/\/|\/\*|{\s*\/\*)\s*(oxlint-disable|eslint-disable|@ts-ignore\b|@ts-expect-error\b|@ts-nocheck\b)/

export const TEST_SKIP_RE = /\b(?:it|test|describe|suite)\.(?:skip|only|todo)\b/

export const TEST_X_RE = /\b(xit|xdescribe|xtest)\s*\(/
