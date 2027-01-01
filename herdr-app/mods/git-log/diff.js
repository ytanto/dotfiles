// Turns `git diff` output into rows. No Herdr imports: test/ runs it under Node.

const MAX_FILE_ROWS = 3000, MAX_LINE = 2000;

/** Options that make diff output independent of the person's git config. */
export const DIFF_ARGS = ["--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/"];

function clean(text) {
  let line = text.endsWith("\r") ? text.slice(0, -1) : text;
  if (line.length > MAX_LINE) line = `${line.slice(0, MAX_LINE)}… (line truncated)`;
  // The text renderer draws a tab as nothing: pad to the next 4-column stop.
  let out = "";
  for (const part of line.split(/(\t)/)) out += part === "\t" ? " ".repeat(4 - (out.length % 4)) : part;
  return out;
}

// Git C-quotes names holding quotes, backslashes or control characters.
function unquote(name) {
  if (!name.startsWith('"')) return name;
  try { return JSON.parse(name); } catch { return name.slice(1, -1); }
}

function headerPath(line) {
  const rest = line.slice("diff --git ".length);
  if (rest.startsWith('"')) return unquote(rest.slice(0, (rest.length - 1) / 2)).slice(2);
  // "a/P b/P": both halves name the same file unless a rename line says otherwise.
  return rest.slice(2, (rest.length - 1) / 2);
}

function push(file, row) {
  if (file.rows.length < MAX_FILE_ROWS) file.rows.push(row);
  else file.truncated = true;
}

export function parseDiff(text) {
  const files = [];
  let file = null, old = 0, next = 0, oldLeft = 0, nextLeft = 0;
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  for (const line of lines) {
    // Counting the hunk's lines keeps a removed "-- x" from reading as a "--- x" header.
    if (file && (oldLeft > 0 || nextLeft > 0)) {
      const kind = line[0] ?? " ";
      if (kind === "-") { file.del++; oldLeft--; push(file, { kind, old: old++, text: clean(line.slice(1)) }); }
      else if (kind === "+") { file.add++; nextLeft--; push(file, { kind, next: next++, text: clean(line.slice(1)) }); }
      else if (kind === "\\") push(file, { kind: "note", text: line.slice(2) });
      else { oldLeft--; nextLeft--; push(file, { kind: " ", old: old++, next: next++, text: clean(line.slice(1)) }); }
      continue;
    }
    if (line.startsWith("diff --git ")) {
      file = { path: headerPath(line), from: null, status: "M", add: 0, del: 0, rows: [], truncated: false };
      files.push(file);
      continue;
    }
    if (!file) continue;
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      old = +hunk[1]; oldLeft = +(hunk[2] ?? 1); next = +hunk[3]; nextLeft = +(hunk[4] ?? 1);
      push(file, { kind: "@", text: clean(line) });
    } else if (line.startsWith("new file mode")) file.status = "A";
    else if (line.startsWith("deleted file mode")) file.status = "D";
    else if (line.startsWith("rename from ")) { file.status = "R"; file.from = unquote(line.slice(12)); }
    else if (line.startsWith("rename to ")) file.path = unquote(line.slice(10));
    else if (line.startsWith("copy from ")) { file.status = "C"; file.from = unquote(line.slice(10)); }
    else if (line.startsWith("copy to ")) file.path = unquote(line.slice(8));
    else if (line.startsWith("old mode ") || line.startsWith("new mode ")) push(file, { kind: "note", text: line });
    else if (line.startsWith("Binary files ")) push(file, { kind: "note", text: "Binary file" });
    else if (line.startsWith("\\")) push(file, { kind: "note", text: line.slice(2) });
  }
  return files;
}

/** An untracked file, shown as if it had been added. `text` null: it could not be read. */
export function addedFile(path, text) {
  const file = { path, from: null, status: "A", add: 0, del: 0, rows: [], truncated: false };
  if (text === null) push(file, { kind: "note", text: "Cannot preview this file (binary, too large, or unreadable)" });
  else if (text.includes("\0")) push(file, { kind: "note", text: "Binary file" });
  else if (text) {
    const lines = text.split("\n");
    if (lines.at(-1) === "") lines.pop();
    file.add = lines.length;
    push(file, { kind: "@", text: `@@ -0,0 +1,${lines.length} @@` });
    for (const [i, line] of lines.entries()) push(file, { kind: "+", next: i + 1, text: clean(line) });
  }
  return file;
}

/** One flat list for a virtual list. `starts` maps a path to its header row. */
export function flatten(files) {
  const rows = [], starts = new Map();
  for (const file of files) {
    starts.set(file.path, rows.length);
    rows.push({ kind: "file", file });
    if (!file.rows.length) rows.push({ kind: "note", text: "No text changes" });
    for (const row of file.rows) rows.push(row);
    if (file.truncated) rows.push({ kind: "note", text: `Only the first ${MAX_FILE_ROWS} lines of this file are shown` });
  }
  return { rows, starts };
}
