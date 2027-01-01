import { div } from "gpui-kit";
import { h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { settings, theme } from "herdr";
import { flatten } from "./diff.js";

const wide = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/gu;
const columns = text => text.length + (text.match(wide)?.length ?? 0);

const fontSize = () => settings().font_size ?? 14;
const rowHeight = () => Math.ceil(fontSize() * 1.6);

export function statusColor(t, status) {
  return status === "A" ? t.ansi2 : status === "D" || status === "U" ? t.ansi1 : status === "R" || status === "C" ? t.ansi4 : t.blocked;
}

/** The scrolling diff of any number of files. Create it in `init`, never in `render`. */
export class DiffView {
  constructor(id) {
    this.id = id;
    this.scroll = VirtualListScrollHandle.new();
    this.set([]);
  }

  set(files) {
    const { rows, starts } = flatten(files);
    this.rows = rows; this.starts = starts;
    let longest = 0, number = 0;
    for (const row of rows) {
      longest = Math.max(longest, columns(row.text ?? row.file.path));
      number = Math.max(number, row.old ?? 0, row.next ?? 0);
    }
    this.longest = longest;
    this.digits = Math.max(3, String(number).length);
  }

  top() { if (this.rows.length) this.scroll.scroll_to_item(0); }

  /** Brings a file's header to the top. False if the file is not here or nothing is laid out yet. */
  reveal(path) {
    const index = this.starts.get(path), page = Math.floor(this.scroll.viewport_size().height / rowHeight());
    if (index === undefined || page < 1) return false;
    // scroll_to_item moves only as far as needed, so going down means asking for the page's last row.
    const down = index * rowHeight() > this.scroll.offset().y;
    this.scroll.scroll_to_item(down ? Math.min(this.rows.length - 1, index + page - 1) : index);
    return true;
  }

  release() { this.scroll.release(); }

  row(row, t, size, height) {
    const line = h_flex().w_full().h(height).flex_none();
    if (row.kind === "file") {
      const { file } = row;
      return line.px(12).gap(10).items_center().bg(t.raised).border_t(1).border_color(t.border)
        .child(div().flex_none().text_color(statusColor(t, file.status)).child(file.status))
        .child(div().flex_none().font_semibold().child(file.from ? `${file.from} → ${file.path}` : file.path))
        .child(div().flex_none().text_color(t.ansi2).child(`+${file.add}`))
        .child(div().flex_none().text_color(t.ansi1).child(`−${file.del}`));
    }
    if (row.kind === "@" || row.kind === "note") return line.px(12).items_center().text_color(t.dim).child(row.text);
    const number = value => div().w(Math.ceil(this.digits * size * 0.62) + 8).flex_none().text_right().text_color(t.dim).child(value === undefined ? "" : String(value));
    return line.items_center()
      .when(row.kind === "+", el => el.bg(`${t.ansi2}1c`)).when(row.kind === "-", el => el.bg(`${t.ansi1}1c`))
      .child(number(row.old)).child(number(row.next))
      .child(div().w(26).flex_none().text_center().text_color(row.kind === "+" ? t.ansi2 : row.kind === "-" ? t.ansi1 : t.dim).child(row.kind))
      .child(div().flex_none().child(row.text || " "));
  }

  render(empty) {
    const t = theme(), { font_family } = settings(), size = fontSize(), height = rowHeight();
    const width = Math.ceil((this.longest + 2 * this.digits + 6) * size * 0.62) + 40;
    if (!this.rows.length) return div().flex_1().min_h(0).p(14).text_color(t.dim).child(empty);
    return div().flex_1().min_h(0).w_full().relative().font_family(font_family ?? "JetBrains Mono").text_size(size)
      .child(div().id(`${this.id}-x`).size_full().overflow_x_scrollbar()
        .child(div().w_full().min_w(width).h_full()
          .child(v_virtual_list(this.id, this.rows.length, height, i => String(i),
            range => this.rows.slice(range.start, range.end).map(row => this.row(row, t, size, height)))
            .track_scroll(this.scroll).size_full())))
      .child(Scrollbar.vertical(this.id).viewport_from_layout().absolute().inset_0());
  }
}
