// Parses git's NUL-separated output. No Herdr imports: test/ runs it under Node.

export const STATUS_ARGS = ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"];

/** Adds what .gitignore hides, naming an ignored folder once instead of everything in it. */
export const IGNORED_ARG = "--ignored=matching";

/** `git status --porcelain=v1 -z --no-renames` as `[{ path, status, untracked }]`.
 *  Ignored paths have status "!"; a folder's path ends in "/". */
export function parseStatus(text) {
  return text.split("\0").filter(Boolean).map(entry => {
    if (entry.startsWith("!! ")) return { path: entry.slice(3), status: "!", untracked: false };
    const xy = entry.slice(0, 2), untracked = xy === "??";
    const conflict = xy.includes("U") || xy === "AA" || xy === "DD";
    const status = conflict ? "U" : xy.includes("D") ? "D" : untracked || xy.includes("A") ? "A" : "M";
    return { path: entry.slice(3), status, untracked };
  });
}

/** `git diff --numstat -z --no-renames` as a map from path to `{ add, del }`. */
export function parseNumstat(text) {
  const stats = new Map();
  for (const entry of text.split("\0")) {
    const [add, del, ...path] = entry.split("\t");
    if (path.length) stats.set(path.join("\t"), { add: Number(add) || 0, del: Number(del) || 0 });
  }
  return stats;
}
