// 右のパネルの「PR」。このタブの PR・自分の PR・レビューする PR を切り替えて見る。
// GitHub を読んで「だれの番か」に分けるのは pr-board コマンド（~/.local/bin。別の非公開リポジトリに置いた
// 道具へのリンク）の仕事で、ここは返ってきた JSON を並べるだけ。Claude は動かないので、トークンは使わない。

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, exec, hc, home, layout, nextCommand, notify, spaces, theme, window } from "herdr";
import { panelTabs } from "./panel-tabs.js";

const VIEWS = [["tab", "このタブ"], ["mine", "自分の PR"], ["review", "レビューする PR"]];
const POLL = 3 * 60 * 1000;
const TITLE_MAX = 64;
// 「見た」を受け取る、全体の窓口のタブ
const DESK = "秘書";
const CI = { ok: ["ansi2", "CI 成功"], fail: ["ansi1", "CI 失敗"], run: ["ansi3", "CI 実行中"], none: ["dim", "CI なし"] };

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// 隠れているあいだも時計は動くので、パネルが出ているときだけ GitHub を読む
function onScreen() {
  const root = layout();
  return !find(root, "panel")?.hidden && find(root, "panel-body")?.active === "changes" && find(root, "changes")?.active === "changes-pr";
}

function ago(iso) {
  const hours = Math.floor((Date.now() - Date.parse(iso)) / 3600000);
  return hours < 1 ? "1 時間以内" : hours < 24 ? `${hours} 時間前` : `${Math.floor(hours / 24)} 日前`;
}

function tabAgent() {
  const tab = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
  const here = agents().filter((a) => a.tab === tab);
  return here.find((a) => a.focused) ?? here[0] ?? null;
}

export default class PrBoard extends View {
  init(_props, cx) {
    this.view = localStorage.getItem("view") ?? "tab";
    // 見せるものの鍵（mine / review / tab:<端末>）-> { lanes, error, at, loading, status }
    this.data = new Map();
    // 開いた・閉じた見出し。既定は道具が決める
    this.folds = {};
    // 「見た」の 1 回目を押した PR と、もう伝えた PR
    this.armed = null;
    this.told = new Set();
    if (checking()) return;
    cx.timer.every(1000, (cx) => this.tick(cx));
    // keys.json などから `pr-board.mine` のように切り替えられる
    cx.spawn(async (cx) => { for (;;) this.show(await nextCommand(), cx); });
  }

  show(view, cx) {
    if (!VIEWS.some(([id]) => id === view)) return;
    this.view = view;
    localStorage.setItem("view", view);
    this.tick(cx);
    cx.notify();
  }

  target() {
    if (this.view !== "tab") return { key: this.view, args: [this.view] };
    const agent = tabAgent();
    return agent ? { key: `tab:${agent.address}`, args: ["tab", agent.address], status: agent.status } : null;
  }

  tick(cx) {
    if (!onScreen()) return;
    const target = this.target(), known = target && this.data.get(target.key);
    // タブの Claude が 1 つ区切りを終えたら、PR を作ったかもしれないので読み直す
    const settled = known && target.status && target.status !== known.status && target.status !== "working";
    const due = settled || (known && Date.now() - known.at > POLL);
    // ほかのアプリを使っているあいだは読み直さない。まだ何も出ていないときだけは読む
    if (target && (!known || (due && window()?.active !== false))) this.refresh(target, cx);
  }

  refresh(target, cx) {
    const entry = this.data.get(target.key) ?? {};
    if (entry.loading) return;
    Object.assign(entry, { loading: true, status: target.status });
    this.data.set(target.key, entry);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec(`${home()}/.local/bin/pr-board`, target.args, { timeout: 60000 });
        const got = JSON.parse(r.stdout);
        entry.error = got.error ?? null;
        if (got.lanes) entry.lanes = got.lanes;
      } catch (e) {
        entry.error = `pr-board を動かせませんでした: ${e?.message ?? e}`;
      }
      entry.loading = false;
      entry.at = Date.now();
      cx.notify();
    });
  }

  // レビュアーが付くと相手に通知が飛ぶので、2 回押して初めて送る
  tell(pr, cx) {
    if (this.armed !== pr.url) {
      this.armed = pr.url;
      cx.notify();
      cx.spawn(async (cx) => { await cx.sleep(5000); if (this.armed === pr.url) { this.armed = null; cx.notify(); } });
      return;
    }
    this.armed = null;
    const desk = agents().find((a) => a.tab_name === DESK);
    if (!desk || !["done", "idle"].includes(desk.status)) {
      notify({ title: "まだ伝えていません", body: desk ? `${DESK}のタブが作業中です。手が空いてから、もう一度押してください` : `${DESK}のタブが見つかりません`, level: "warning" });
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      const r = await hc(["send", desk.address, `${pr.repo} ${pr.number} を見た。レビュアーを付けて ${pr.url}`]);
      if (r.code === 0) this.told.add(pr.url);
      else notify({ title: "送れませんでした", body: r.stderr.trim(), level: "error" });
      cx.notify();
    });
    cx.notify();
  }

  button(id, label, t, tooltip, onClick, primary = false) {
    return div().id(id).px(7).py(2).flex_none().rounded(5).text_size(11.5).cursor_pointer()
      .bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
      .hover((s) => s.bg(primary ? t.accent : t.hover)).tooltip(tooltip)
      // 行を押すと PR が開くので、ボタンを押したぶんは行に渡さない
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  row(pr, t) {
    const [color, ci] = CI[pr.ci] ?? CI.none;
    const title = pr.title.length > TITLE_MAX ? `${pr.title.slice(0, TITLE_MAX)}…` : pr.title;
    const facts = [pr.who, pr.note, ago(pr.updated)].filter(Boolean).join(" · ");
    const told = this.told.has(pr.url), armed = this.armed === pr.url;
    return h_flex().id(`pr-${pr.url}`).px(8).py(6).gap(8).items_start().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(`${pr.title}（押すとブラウザで開きます）`)
      .on_click(() => { exec("open", [pr.url]); })
      .child(div().id(`ci-${pr.url}`).mt(5).size(7).rounded(4).flex_none().bg(t[color]).tooltip(ci))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().w_full().whitespace_normal().text_size(12.5).text_color(pr.dim ? t.muted : t.foreground).child(title))
        .child(h_flex().gap(6).items_center().text_size(11.5)
          .when(pr.order != null, (el) => el.child(div().flex_none().text_color(t.foreground).child(`${pr.order} 番`)))
          .child(div().flex_none().text_color(pr.dim ? t.dim : t.accent).child(`${pr.repo} #${pr.number}`))
          .when(Boolean(pr.state), (el) => el.child(div().flex_none().px(5).rounded(4).bg(t.raised).text_color(t.muted).child(pr.state)))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(facts))
          .when(Boolean(pr.doc), (el) => el.child(this.button(`doc-${pr.url}`, "資料", t, pr.doc ?? "", () => { exec("open", [pr.doc]); })))
          .when(pr.seen && told, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child("伝えました")))
          .when(pr.seen && !told, (el) => el.child(this.button(`seen-${pr.url}`, armed ? "レビュアーを付ける？" : "見た", t,
            armed ? `もう一度押すと、${DESK}に伝えます` : `${DESK}に「見た」と伝えて、レビュアーを付けてもらいます`, (cx) => this.tell(pr, cx), armed)))));
  }

  lane(key, lane, t) {
    const id = `${key}/${lane.key}`, folded = this.folds[id] ?? lane.fold;
    return v_flex().w_full()
      .child(h_flex().id(`lane-${id}`).px(8).h(26).gap(5).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
        .text_size(11.5).text_color(t.muted)
        .on_click((_e, cx) => { this.folds[id] = !folded; cx.notify(); })
        .child(div().flex_none().child(folded ? "▸" : "▾"))
        .child(div().min_w(0).truncate().font_semibold().child(lane.label))
        .child(div().flex_none().text_color(t.dim).child(String(lane.prs.length))))
      .when(!folded, (el) => el.children(lane.prs.map((pr) => this.row(pr, t))));
  }

  render() {
    const t = theme(), target = this.target(), entry = target && this.data.get(target.key);
    const lanes = entry?.lanes ?? [];
    const note = entry?.error ?? (lanes.length ? null : !target ? "このタブに Claude はいません" : !entry || entry.loading ? "読み込み中…" : "PR はありません");
    return v_flex().id("pr-board").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .bg(t.background).border_1().border_color(t.border).rounded(10)
      .child(h_flex().h(32).flex_none().pl(14).pr(8).gap(8).items_center().text_size(12.5)
        .child(panelTabs(t, "PR"))
        .child(div().flex_1())
        .when(Boolean(target), (el) => el.child(div().id("reload").px(7).h(22).flex().flex_none().items_center().rounded(6).cursor_pointer().text_size(12).text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.refresh(target, cx)).child(entry?.loading ? "読み込み中…" : "更新"))))
      .child(h_flex().flex_none().px(8).pb(6).gap(4).children(VIEWS.map(([id, label]) => div().id(`view-${id}`).px(8).h(24).flex().items_center().rounded(6)
        .cursor_pointer().text_size(12).bg(this.view === id ? t.selected : t.background).text_color(this.view === id ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.show(id, cx)).child(label))))
      .when(Boolean(note), (el) => el.child(div().flex_none().w_full().whitespace_normal().px(14).py(8).text_size(12).text_color(entry?.error ? t.ansi1 : t.dim).child(note)))
      .child(v_flex().id("pr-list").flex_1().min_h(0).overflow_y_scrollbar().px(6).pb(8).gap(6)
        .children(lanes.map((lane) => this.lane(target.key, lane, t))));
  }
}
