import { exec, readTextFile } from "herdr";
import { addedFile, DIFF_ARGS, parseDiff } from "./diff.js";
import { git } from "./git.js";
import { parseNumstat, parseStatus, STATUS_ARGS } from "./status.js";

const MAX_UNTRACKED = 200;

// What the working tree is compared with: HEAD, or nothing before the first commit.
async function base(root, on) {
  const head = await exec("git", ["rev-parse", "--verify", "--quiet", "HEAD"], { cwd: root, on });
  return head.code === 0 ? "HEAD" : (await git(root, on, ["hash-object", "-t", "tree", "/dev/null"])).trim();
}

/** Every uncommitted change, staged or not: `[{ path, status, untracked, add, del }]`. */
export async function changes(root, on) {
  const files = parseStatus(await git(root, on, STATUS_ARGS));
  if (files.every(f => f.untracked)) return files.map(f => ({ ...f, add: 0, del: 0 }));
  const stats = parseNumstat(await git(root, on, ["diff", await base(root, on), "--numstat", "-z", "--no-renames"]));
  return files.map(f => ({ ...f, add: 0, del: 0, ...stats.get(f.path) }));
}

/** The same changes as parsed diffs, sorted by path. */
export async function diffs(root, on) {
  const untracked = parseStatus(await git(root, on, STATUS_ARGS)).filter(f => f.untracked);
  const files = parseDiff(await git(root, on, ["diff", await base(root, on), "--no-renames", ...DIFF_ARGS]));
  for (const { path } of untracked.slice(0, MAX_UNTRACKED)) {
    // A path ending in "/" is another repository inside this one.
    const text = path.endsWith("/") ? null : await readTextFile(`${root}/${path}`, { on }).catch(() => null);
    files.push(addedFile(path, text));
  }
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
