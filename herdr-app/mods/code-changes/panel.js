import { div } from "gpui-kit";
import { h_flex, Scrollbar, v_flex, v_virtual_list } from "gpui-base";
import { checking, props, setShared, shared, theme, watchFolder, window } from "herdr";
import { location, openTab } from "./context.js";
import { statusColor } from "./diff-view.js";
import { repoName, topLevel } from "./git.js";
import { panelTabs } from "./panel-tabs.js";
import { changes } from "./repo.js";

const POLL = 10000, ROW = 26;
const same = (a, b) => a && a.cwd === b.cwd && a.on === b.on && a.space === b.space;

export class Panel {
  constructor(cx) {
    this.refresh(cx);
    if (!checking()) cx.timer.every(1000, cx => {
      if (window()?.active !== false && Date.now() >= this.due) this.refresh(cx);
    });
  }

  close() { this.watch?.cancel(); }

  /** Loads the current folder; `at` changes identity on every move, so late answers are dropped. */
  refresh(cx) {
    const now = location(), here = same(this.at, now) ? this.at : now;
    if (here !== this.at) {
      this.watch?.cancel(); this.watch = null;
      this.at = here; this.root = null; this.files = []; this.error = null; this.loading = false;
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
        if (!root) { this.files = []; this.error = null; return; }
        if (!here.on && !this.watch && !checking()) this.follow(here, root, cx);
        const files = await changes(root, here.on);
        if (this.at === here) { this.files = files; this.error = null; }
      } catch (e) {
        if (this.at === here) this.error = String(e?.message ?? e);
      } finally {
        if (this.at === here) {
          this.loading = false; this.loaded = true;
          this.due = this.again ? 0 : Date.now() + POLL;
        }
        cx.notify();
      }
    });
  }

  follow(here, root, cx) {
    this.watch = watchFolder(root);
    cx.spawn(async cx => {
      try {
        while (this.at === here) {
          const paths = await this.watch;
          if (this.at !== here) return;
          if (paths.length) this.refresh(cx);
          await cx.sleep(500);
          if (this.at === here) this.watch = watchFolder(root);
        }
      } catch { /* Too many folders to watch: the timer still refreshes. */ }
    });
  }

  show(path, cx) {
    const { root } = this, { on } = this.at;
    if (!root) return;
    const key = JSON.stringify([on, root]);
    // The diff tab scrolls to `path` whenever `n` moves on.
    setShared("code-changes.target", { key, path, n: (shared("code-changes.target")?.n ?? 0) + 1 });
    openTab("code-changes", key, "Diff", { view: "diff", root, on }, cx);
  }

  row(file, t) {
    const parts = file.path.split("/"), name = parts.pop();
    const small = (text, color) => div().flex_none().text_size(11).text_color(color).child(text);
    return h_flex().w_full().h(ROW).px(8).gap(8).items_center().rounded(6).cursor_pointer().hover(s => s.bg(t.hover))
      .child(div().w(12).flex_none().text_size(11).text_color(statusColor(t, file.status)).child(file.status))
      .child(div().flex_none().max_w(220).truncate().child(name))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(parts.join("/")))
      .when(file.add > 0, el => el.child(small(`+${file.add}`, t.ansi2)))
      .when(file.del > 0, el => el.child(small(`−${file.del}`, t.ansi1)));
  }

  link(id, label, t, action) {
    return div().id(id).px(7).h(22).flex_none().flex().items_center().rounded(6).cursor_pointer().text_size(12).text_color(t.muted)
      .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => action(cx)).child(label);
  }

  render(cx) {
    if (!same(this.at, location())) this.refresh(cx);
    const t = theme(), bare = props()?.bare === true, { files, root } = this;
    const note = this.error ?? (files.length ? null : !this.at.cwd ? "No folder" : this.loading && !root ? "Loading changes…" : root ? "No uncommitted changes" : "Not a git repository");
    return v_flex().id("code-changes").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(!bare, el => el.bg(t.background).border_1().border_color(t.border).rounded(10))
      .child(h_flex().h(32).flex_none().pl(14).pr(8).gap(6).items_center().text_size(12.5)
        .child(panelTabs(t, "Changes"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(root ? `${repoName(root)} · ${files.length}` : ""))
        .when(files.length > 0, el => el.child(this.link("diff", "Diff", t, cx => this.show(null, cx)))))
      .when(Boolean(note), el => el.child(div().flex_none().px(14).py(8).text_size(12).text_color(this.error ? t.ansi1 : t.dim).child(note)))
      .child(div().flex_1().min_h(0).px(6).relative()
        .child(v_virtual_list("code-changes-list", files.length, ROW, i => files[i].path,
          range => files.slice(range.start, range.end).map(file => this.row(file, t)))
          .on_item_click((path, cx) => this.show(path, cx)).size_full())
        .child(Scrollbar.vertical("code-changes-list").absolute().inset_0()));
  }
}
