import { exec } from "herdr";

// Reads must not write under .git: the folder watch would see it and refresh forever.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotePath=false",
  "-c", "diff.autoRefreshIndex=false", "-c", "log.showSignature=false", "-c", "log.showRoot=true"];

/** Runs a read-only git command and returns its output; throws git's message on failure. */
export async function git(root, on, args) {
  const r = await exec("git", [...READ, ...args], { cwd: root, on });
  if (r.code !== 0) throw new Error(r.stderr.trim() || `git ${args[0]} failed`);
  return r.stdout;
}

/** The repository holding `cwd`, or null outside one. */
export async function topLevel(cwd, on) {
  const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
  return r.code === 0 ? r.stdout.replace(/\r?\n$/, "") : null;
}

export const repoName = root => root?.split("/").filter(Boolean).pop() ?? "";
