function stripAb(raw) {
  let path = raw.trim()
  if (path.startsWith('"') && path.endsWith('"')) path = path.slice(1, -1)
  if (path === "/dev/null") return path
  if (path.startsWith("a/") || path.startsWith("b/")) return path.slice(2)
  return path
}

function parseGitPaths(line) {
  const rest = line.slice("diff --git ".length)
  const marker = " b/"
  const index = rest.lastIndexOf(marker)
  if (index === -1) {
    return { oldPath: stripAb(rest), path: stripAb(rest) }
  }
  return {
    oldPath: stripAb(rest.slice(0, index)),
    path: stripAb(rest.slice(index + 1)),
  }
}

function emptyChange(path, oldPath) {
  return {
    path,
    oldPath,
    status: "modified",
    addedLines: [],
    removedLines: [],
    oldLines: [],
    newLines: [],
  }
}

function finalize(current) {
  const oldEnded = current.oldLines.length > 0
  const newEnded = current.newLines.length > 0
  return {
    path: current.path,
    oldPath: current.oldPath ?? current.path,
    status: current.status,
    addedLines: current.addedLines,
    removedLines: current.removedLines,
    oldContent: oldEnded ? `${current.oldLines.join("\n")}\n` : "",
    newContent: newEnded ? `${current.newLines.join("\n")}\n` : "",
  }
}

export function parseDiff(diffText) {
  const files = []
  let current = null
  let oldLine = 0
  let newLine = 0

  for (const line of String(diffText).split("\n")) {
    if (line.startsWith("diff --git ")) {
      if (current) files.push(finalize(current))
      const paths = parseGitPaths(line)
      current = emptyChange(paths.path, paths.oldPath)
      oldLine = 0
      newLine = 0
      continue
    }
    if (!current) continue
    if (line.startsWith("new file mode")) {
      current.status = "added"
      continue
    }
    if (line.startsWith("deleted file mode")) {
      current.status = "deleted"
      continue
    }
    if (line.startsWith("rename from ")) {
      current.status = "renamed"
      current.oldPath = line.slice("rename from ".length)
      continue
    }
    if (line.startsWith("rename to ")) {
      current.path = line.slice("rename to ".length)
      continue
    }
    if (line.startsWith("--- ")) {
      const path = stripAb(line.slice(4))
      if (path !== "/dev/null") current.oldPath = path
      continue
    }
    if (line.startsWith("+++ ")) {
      const path = stripAb(line.slice(4))
      if (path !== "/dev/null") current.path = path
      continue
    }
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
    if (hunk) {
      oldLine = Number(hunk[1])
      newLine = Number(hunk[2])
      continue
    }
    if (line.startsWith("\\")) continue
    if (line.startsWith("+")) {
      const text = line.slice(1)
      current.addedLines.push({ line: newLine, text })
      current.newLines.push(text)
      newLine += 1
      continue
    }
    if (line.startsWith("-")) {
      const text = line.slice(1)
      current.removedLines.push({ line: oldLine, text })
      current.oldLines.push(text)
      oldLine += 1
      continue
    }
    if (line.startsWith(" ")) {
      const text = line.slice(1)
      current.oldLines.push(text)
      current.newLines.push(text)
      oldLine += 1
      newLine += 1
    }
  }
  if (current) files.push(finalize(current))
  return files
}
