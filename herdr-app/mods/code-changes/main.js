// https://github.com/tokuhirom/my-herdr-mods の 3bf73cb から写したもの（MIT。LICENSE を見る）。
// 見るだけにするため、元にあったコミットの入力欄・ボタンと、その処理は外してある
// （エージェントが作業中のフォルダで、押し間違えて全部コミットしないように）。
//
// One mod, two views: the list of changed files for the side panel, and with
// `view: "diff"` the diff it opens in the main area.
import { View } from "gpui-kit";
import { props } from "herdr";
import { DiffPane } from "./pane.js";
import { Panel } from "./panel.js";

export default class CodeChanges extends View {
  init(_props, cx) {
    this.view = props()?.view === "diff" ? new DiffPane(props(), cx) : new Panel(cx);
  }
  render(cx) { return this.view.render(cx); }
  async close(cx) { this.view.close(cx); }
}
