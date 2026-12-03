// Claude Code PreToolUse hook: only verify-gates.mjs may write _workspace/gates.json.
// shortcut: string matching on tool input, so an agent determined to obfuscate a path can slip past.
// That is why CI re-runs the gates and never trusts this file; this hook stops the easy forgery.
import { readFileSync } from "node:fs"

const TARGET = /gates\.json/
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"])

export function blockReason({ tool_name: tool, tool_input: input = {} }) {
  if (WRITE_TOOLS.has(tool)) {
    const path = String(input.file_path ?? input.notebook_path ?? "")
    return TARGET.test(path) ? "gates.json is written only by scripts/verify-gates.mjs. Run that instead." : null
  }
  if (tool === "Bash") {
    const command = String(input.command ?? "")
    // Running verify-gates.mjs never names gates.json, so any mention means something else is touching it.
    if (!TARGET.test(command)) return null
    return "Shell commands may not touch gates.json. Run node scripts/verify-gates.mjs, and read the file with the Read tool."
  }
  return null
}

function selfCheck() {
  const cases = [
    [{ tool_name: "Write", tool_input: { file_path: "_workspace/gates.json" } }, true],
    [{ tool_name: "Edit", tool_input: { file_path: "C:\\repo\\_workspace\\gates.json" } }, true],
    [{ tool_name: "Bash", tool_input: { command: "echo '{}' > _workspace/gates.json" } }, true],
    [{ tool_name: "Bash", tool_input: { command: "node scripts/verify-gates.mjs" } }, false],
    [{ tool_name: "Bash", tool_input: { command: "node scripts/verify-gates.mjs; echo x > _workspace/gates.json" } }, true],
    [{ tool_name: "Write", tool_input: { file_path: "src/app.ts" } }, false],
    [{ tool_name: "Read", tool_input: { file_path: "_workspace/gates.json" } }, false],
  ]
  for (const [event, blocked] of cases) {
    if (Boolean(blockReason(event)) !== blocked) throw new Error(`wrong verdict for ${JSON.stringify(event)}`)
  }
  console.log("self-check ok")
}

if (process.argv.includes("--self-check")) {
  selfCheck()
  process.exit(0)
}

let event
try {
  event = JSON.parse(readFileSync(0, "utf8"))
} catch {
  process.exit(0) // not a hook payload; nothing to guard
}
const reason = blockReason(event)
if (reason) {
  console.error(reason)
  process.exit(2) // exit 2 blocks the tool call and shows stderr to Claude
}
