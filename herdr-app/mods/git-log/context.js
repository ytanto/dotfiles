import { focused, panes, run, setShared, shared, spaces, window } from "herdr";

// Last terminal folder per space, so showing one of our own tabs (which have no
// folder) keeps the panels on the project the person was working in.
const last = new Map();

/** Where the person is working: `{ cwd, on, space }`; `on` is the machine, null here. */
export function location() {
  const space = spaces().find(s => s.active), f = focused();
  if (!space) return { cwd: null, on: null, space: null };
  if (f && f.pane === null && f.terminal && f.cwd) {
    return { cwd: f.cwd, on: f.terminal.includes("/") ? f.terminal.split("/")[0] : null, space: space.id };
  }
  const all = panes(), on = space.machine ?? null;
  const pane = f?.pane ? all.find(p => p.pane === f.pane) : null;
  if (pane?.terminal && pane.cwd) last.set(space.id, pane.cwd);
  const tabs = new Set(space.tabs.map(t => t.id));
  const cwd = last.get(space.id) || all.find(p => p.terminal && p.cwd && tabs.has(p.tab))?.cwd || space.folder || null;
  return { cwd, on, space: space.id };
}

/** True while the window is in use and a pane of `mod` is in the shown tab. */
export function paneShown(mod) {
  if (window()?.active === false) return false;
  const tab = spaces().find(s => s.active)?.tabs.find(t => t.active)?.id;
  return panes().some(p => p.mod === mod && p.tab === tab);
}

/** Hands the keyboard to a view each time its pane becomes the focused one. Call `check` from
 *  `render`. Herdr focuses the pane only, and a focus asked for in `init` is lost to it. */
export class PaneFocus {
  /** `key`: as given to `openTab`. */
  constructor(mod, key) { this.mod = mod; this.key = key; this.had = false; this.asked = 0; }

  mine() {
    const pane = focused()?.pane;
    // Other copies render too: without the key, one could take the keyboard meant for another.
    return Boolean(pane) && shared(`${this.mod}.panes`)?.[pane] === this.key;
  }

  /** `target` returns what to focus, or null while there is nothing yet. */
  check(target, cx) {
    const has = this.mine(), asked = shared(`${this.mod}.asked`) ?? 0;
    // A hidden tab does not render, so it cannot see that it lost focus: `openTab` counts instead.
    if ((has === this.had && (!has || asked === this.asked)) || (has && !target())) return;
    this.had = has; this.asked = asked;
    if (has) cx.spawn(async cx => { await cx.sleep(100); if (this.mine()) target()?.focus(); });
  }
}

const opening = new Set();

/** Shows `mod` in a tab of the active space, going back to the tab already open for `key`.
 *  A pane does not report its props, so which pane shows what is kept in shared state. */
export function openTab(mod, key, name, props, cx) {
  const space = spaces().find(s => s.active);
  if (!space) return;
  const store = `${mod}.panes`, tabs = new Set(space.tabs.map(t => t.id));
  const known = shared(store) ?? {}, all = panes();
  const open = all.find(p => p.mod === mod && known[p.pane] === key && tabs.has(p.tab));
  if (open) {
    run("tab.select", { id: open.tab });
    run("pane.focus", { pane: open.pane });
    setShared(`${mod}.asked`, (shared(`${mod}.asked`) ?? 0) + 1);
    return;
  }
  const guard = `${space.id}\0${mod}\0${key}`;
  if (opening.has(guard)) return;
  opening.add(guard);
  const before = new Set(all.map(p => p.pane));
  cx.spawn(async cx => {
    try {
      run("tab.new", { mod, name, props });
      for (let i = 0; i < 40; i++) {
        const now = panes(), pane = now.find(p => p.mod === mod && !before.has(p.pane));
        if (pane) {
          const alive = new Set(now.map(p => p.pane)), kept = {};
          for (const [id, value] of Object.entries(shared(store) ?? {})) if (alive.has(id)) kept[id] = value;
          setShared(store, { ...kept, [pane.pane]: key });
          run("pane.rename", { pane: pane.pane, name });
          return;
        }
        await cx.sleep(50);
      }
    } finally {
      opening.delete(guard);
    }
  });
}
