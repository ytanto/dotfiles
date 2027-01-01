// Parses `git log`. No Herdr imports: test/ runs it under Node.

const FORMAT = ["%H", "%h", "%P", "%an", "%at", "%D", "%s"].join("%x1f");

export const logArgs = (count, all) =>
  ["log", "-z", `--format=${FORMAT}`, "-n", String(count), ...(all ? ["HEAD", "--branches", "--remotes", "--tags"] : [])];

export function parseLog(text) {
  return text.split("\0").filter(Boolean).map(entry => {
    const [sha, short, parents, author, at, refs, ...subject] = entry.split("\x1f");
    return {
      sha, short, author, at: Number(at) * 1000,
      parents: parents.split(" ").filter(Boolean),
      refs: refs.split(", ").filter(Boolean),
      subject: subject.join("\x1f"),
    };
  });
}

export function ago(at, now) {
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  const days = Math.floor(minutes / 60 / 24);
  return days < 30 ? `${days}d` : days < 365 ? `${Math.floor(days / 30)}mo` : `${Math.floor(days / 365)}y`;
}
