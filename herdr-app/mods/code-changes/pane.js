import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, shared, theme, watchFolder } from "herdr";
import { paneShown } from "./context.js";
import { DiffView } from "./diff-view.js";
import { repoName } from "./git.js";
import { diffs } from "./repo.js";

const POLL = 10000;

/** Every uncommitted change of one repository, kept up to date while it is on screen. */
export class DiffPane {
  constructor({ root, on }, cx) {
    this.root = root; this.on = on ?? null; this.key = JSON.stringify([this.on, root]);
    this.view = new DiffView("code-diff");
    this.files = []; this.stamp = null; this.seen = 0; this.due = 0;
    this.refresh(cx);
    if (checking()) return;
    cx.timer.every(1000, cx => { if (Date.now() >= this.due && paneShown("code-changes")) this.refresh(cx); });
    if (!this.on) this.follow(cx);
  }

  close() { this.closed = true; this.watch?.cancel(); this.view.release(); }

  follow(cx) {
    cx.spawn(async cx => {
      try {
        while (!this.closed) {
          this.watch = watchFolder(this.root);
          // Due now; the timer picks it up once this tab is on screen.
          if ((await this.watch).length) { this.due = 0; this.stale = true; }
          await cx.sleep(300);
        }
      } catch { /* Too many folders to watch: the timer still refreshes. */ }
    });
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true; this.stale = false; this.due = Date.now() + POLL;
    cx.spawn(async cx => {
      try {
        const files = await diffs(this.root, this.on), stamp = JSON.stringify(files);
        if (this.closed) return;
        // An unchanged diff keeps its rows, and so its scroll position.
        if (stamp !== this.stamp) { this.files = files; this.stamp = stamp; this.view.set(files); }
        this.error = null; this.loaded = true;
      } catch (e) {
        this.error = String(e?.message ?? e);
      } finally {
        this.loading = false;
        if (this.stale) this.due = 0;
        if (!this.closed) cx.notify();
        // The first diff has no size until it is drawn: scroll to the clicked file after that.
        await cx.sleep(100);
        if (!this.closed && this.pending()) cx.notify();
      }
    });
  }

  /** The file last clicked in the panel, until the diff has scrolled to it. */
  pending() {
    const target = shared("code-changes.target");
    return this.loaded && target?.key === this.key && target.n !== this.seen ? target : null;
  }

  render() {
    const t = theme(), target = this.pending();
    if (target) {
      // A file the diff does not hold yet is revealed once a refresh brings it.
      if (!target.path || this.view.reveal(target.path)) this.seen = target.n;
    }
    const add = this.files.reduce((n, f) => n + f.add, 0), del = this.files.reduce((n, f) => n + f.del, 0);
    return v_flex().id("code-diff-pane").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().px(14).gap(10).items_center().border_b(1).border_color(t.border).text_size(12)
        .child(div().font_medium().child(repoName(this.root)))
        .child(div().flex_1().text_color(t.dim).child(`${this.files.length} changed ${this.files.length === 1 ? "file" : "files"}`))
        .child(div().text_color(t.ansi2).child(`+${add}`)).child(div().text_color(t.ansi1).child(`−${del}`)))
      .when(Boolean(this.error), el => el.child(div().flex_none().px(14).py(8).text_color(t.ansi1).child(this.error)))
      .child(this.view.render(this.loaded ? "No uncommitted changes" : this.error ? "" : "Loading changes…"));
  }
}
