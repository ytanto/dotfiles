import { setShared, shared } from "herdr";

// The selected commit of each repository, shared by the panel and the commit tab.
const STORE = "git-log.selected";

export const repoKey = (root, on) => JSON.stringify([on ?? null, root]);
export const selected = key => shared(STORE)?.[key] ?? null;
export const select = (key, sha) => setShared(STORE, { ...shared(STORE), [key]: sha });
