import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme } from "herdr";
import { DIFF_ARGS, parseDiff } from "./diff.js";
import { DiffView } from "./diff-view.js";
import { git } from "./git.js";
import { repoKey, selected } from "./selection.js";

/** The commit selected in the panel. It follows the selection, so one tab serves a repository. */
export class CommitPane {
  constructor({ root, on }) {
    this.root = root; this.on = on ?? null; this.key = repoKey(root, on);
    this.diff = new DiffView("git-log-diff");
    this.sha = null; this.detail = null;
  }

  close() { this.closed = true; this.diff.release(); }

  load(sha, cx) {
    this.sha = sha; this.detail = null; this.error = null; this.diff.set([]);
    cx.spawn(async cx => {
      // Holding an arrow key passes over commits: only load the one it stops at.
      await cx.sleep(60);
      if (this.sha !== sha || this.closed) return;
      try {
        const head = await git(this.root, this.on, ["show", "-s", "--format=%an <%ae>%x1f%ad%x1f%B", "--date=iso", sha]);
        // A merge is shown as what it brought into its first parent.
        const patch = await git(this.root, this.on, ["show", "--format=", "-m", "--first-parent", "-M", ...DIFF_ARGS, sha]);
        if (this.sha !== sha || this.closed) return;
        const [author, date, ...body] = head.split("\x1f"), files = parseDiff(patch);
        this.detail = { author, date, body: body.join("\x1f").trim() };
        this.diff.set(files); this.diff.top();
      } catch (e) {
        if (this.sha === sha) this.error = String(e?.message ?? e);
      }
      if (!this.closed) cx.notify();
    });
  }

  render(cx) {
    const sha = selected(this.key);
    if (sha && sha !== this.sha) this.load(sha, cx);
    const t = theme(), d = this.detail;
    const pane = v_flex().id("commit").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13);
    if (!d) return pane.child(div().p(14).text_color(this.error ? t.ansi1 : t.dim).child(this.error ?? (this.sha ? "Loading commit…" : "Select a commit in the Log panel")));
    const [subject, ...rest] = d.body.split("\n"), body = rest.join("\n").trim();
    return pane
      .child(v_flex().id("commit-message").flex_none().max_h(220).overflow_y_scroll().px(14).py(10).gap(4).border_b(1).border_color(t.border)
        .child(div().text_size(14).font_semibold().child(subject || "(no message)"))
        .child(div().text_size(11.5).text_color(t.dim).child(`${this.sha.slice(0, 12)} · ${d.author} · ${d.date}`))
        .when(Boolean(body), el => el.child(v_flex().pt(4).text_size(12.5).text_color(t.muted).children(body.split("\n").map(line => div().min_h(16).child(line))))))
      .child(this.diff.render("No file changes"));
  }
}
