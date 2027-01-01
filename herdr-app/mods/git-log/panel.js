import { div } from "gpui-kit";
import { h_flex, Scrollbar, v_flex, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { checking, props, theme, window } from "herdr";
import { location, openTab } from "./context.js";
import { git, topLevel } from "./git.js";
import { ago, logArgs, parseLog } from "./log.js";
import { panelTabs } from "./panel-tabs.js";
import { repoKey, select, selected } from "./selection.js";

const PAGE = 200, POLL = 10000, ROW = 44, MORE = "more";
const same = (a, b) => a && a.cwd === b.cwd && a.on === b.on && a.space === b.space;

export class Panel {
  constructor(cx) {
    this.focus = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.all = false;
    this.refresh(cx);
    if (!checking()) cx.timer.every(1000, cx => {
      if (window()?.active !== false && Date.now() >= this.due) this.refresh(cx);
    });
  }

  close() { this.closed = true; this.scroll.release(); }

  /** Loads the current folder's log; `at` changes identity on every move, so late answers are dropped. */
  refresh(cx) {
    const now = location(), here = same(this.at, now) ? this.at : now;
    if (here !== this.at) {
      this.at = here; this.root = null; this.text = null; this.commits = []; this.count = PAGE; this.more = false;
      this.error = null; this.loading = false;
    }
    this.due = Date.now() + POLL;
    if (!here.cwd) return;
    if (this.loading) { this.again = true; return; }
    this.loading = true; this.again = false;
    cx.spawn(async cx => {
      try {
        const root = await topLevel(here.cwd, here.on);
        if (this.at !== here) return;
        this.root = root;
        if (!root) { this.text = null; this.commits = []; this.more = false; this.error = null; return; }
        const { count, all } = this, text = await git(root, here.on, logArgs(count, all));
        if (this.at !== here) return;
        this.error = null;
        if (text !== this.text) { this.text = text; this.commits = parseLog(text); }
        this.more = this.commits.length === count;
      } catch (e) {
        if (this.at === here) this.error = String(e?.message ?? e);
      } finally {
        if (this.at === here) {
          this.loading = false;
          this.due = Date.now() + POLL;
          if (this.again && !this.closed) this.refresh(cx);
        }
        if (!this.closed) cx.notify();
      }
    });
  }

  press(sha, cx) {
    if (sha === MORE) { this.count += PAGE; this.refresh(cx); cx.notify(); return; }
    const { root } = this, { on } = this.at;
    if (!root || !sha) return;
    const key = repoKey(root, on);
    select(key, sha);
    openTab("git-log", `commit:${key}`, "Commit", { view: "commit", root, on }, cx);
    // Opening the tab moves the keyboard there; take it back so the arrow keys go on browsing.
    cx.spawn(async cx => { await cx.sleep(150); if (!this.closed) this.focus.focus(); });
  }

  key(e, cx) {
    const { control, alt, platform } = e.modifiers;
    if (control || alt || platform || !this.commits.length || !this.root) return;
    const key = repoKey(this.root, this.at.on), last = this.commits.length - 1;
    const now = this.commits.findIndex(c => c.sha === selected(key));
    if (e.key === "enter") { cx.stop_propagation(); this.press(this.commits[now]?.sha, cx); return; }
    const to = { j: now + 1, down: now + 1, k: now - 1, up: now - 1, pagedown: now + 10, pageup: now - 10, home: 0, end: last }[e.key];
    if (to === undefined) return;
    cx.stop_propagation();
    if (now === last && to > last && this.more) { this.press(MORE, cx); return; }
    const index = Math.max(0, Math.min(last, to));
    this.scroll.scroll_to_item(index, "center");
    // An open commit tab follows the selection.
    select(key, this.commits[index].sha);
    cx.notify();
  }

  row(commit, t, now, current) {
    if (!commit) return h_flex().w_full().h(ROW).items_center().justify_center().cursor_pointer().text_color(t.muted).hover(s => s.bg(t.hover)).child(this.loading ? "Loading…" : "Load more");
    return v_flex().w_full().h(ROW).px(8).justify_center().gap(2).rounded(6).cursor_pointer()
      .when(commit.sha === current, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .child(h_flex().w_full().gap(6).items_center()
        .children(commit.refs.slice(0, 3).map(ref => div().flex_none().max_w(130).truncate().px(5).rounded(4).text_size(10.5)
          .bg(`${t.accent}24`).text_color(t.accent).child(ref.replace("HEAD -> ", ""))))
        .child(div().flex_1().min_w(0).truncate().child(commit.subject)))
      .child(h_flex().w_full().gap(8).text_size(11).text_color(t.dim)
        .child(div().flex_none().child(commit.short))
        .child(div().flex_1().min_w(0).truncate().child(commit.author))
        .child(div().flex_none().child(ago(commit.at, now))));
  }

  render(cx) {
    if (!same(this.at, location())) this.refresh(cx);
    const t = theme(), bare = props()?.bare === true, now = Date.now(), { commits, root } = this;
    const total = commits.length + (this.more ? 1 : 0), current = root && selected(repoKey(root, this.at.on));
    const note = this.error ?? (commits.length ? null : !this.at.cwd ? "No folder" : this.loading ? "Loading commits…" : root ? "No commits" : "Not a git repository");
    return v_flex().id("git-log").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, el => el.bg(t.background).border_1().border_color(t.border).rounded(10))
      .track_focus(this.focus).on_key_down((e, cx) => this.key(e, cx))
      .on_mouse_down("left", () => this.focus.focus())
      .child(h_flex().h(32).flex_none().pl(14).pr(8).gap(8).items_center().text_size(12.5)
        .child(panelTabs(t, "Log"))
        .child(div().flex_1())
        .child(div().id("all").px(7).h(22).flex_none().flex().items_center().rounded(6).cursor_pointer().text_size(12).hover(s => s.bg(t.hover))
          .when(this.all, el => el.bg(t.selected)).text_color(this.all ? t.foreground : t.muted)
          .on_click((_e, cx) => { this.all = !this.all; this.refresh(cx); cx.notify(); }).child("All branches")))
      .when(Boolean(note), el => el.child(div().flex_none().px(14).py(8).text_size(12).text_color(this.error ? t.ansi1 : t.dim).child(note)))
      .child(div().flex_1().min_h(0).px(6).relative()
        .child(v_virtual_list("git-log-list", total, ROW, i => commits[i]?.sha ?? MORE,
          range => Array.from({ length: range.end - range.start }, (_, i) => this.row(commits[range.start + i], t, now, current)))
          .track_scroll(this.scroll).on_item_click((sha, cx) => this.press(sha, cx)).size_full())
        .child(Scrollbar.vertical("git-log-list").absolute().inset_0()));
  }
}
