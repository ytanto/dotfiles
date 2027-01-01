// git-log・code-changes と同じもの（出どころとライセンスは git-log/main.js と git-log/LICENSE）。
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run } from "herdr";

// The layout stacks these where Herdr's main layout has its Changes panel,
// under the same id, so Herdr's own Changes button shows and hides both.
const STACK = "changes", TABS = [["changes-list", "Changes"], ["changes-log", "Log"], ["changes-pr", "PR"]];

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

/** The panel's title: a switch between them, or `title` alone in another layout. */
export function panelTabs(t, title) {
  const stack = find(layout(), STACK);
  if (stack?.type !== "stack" || !TABS.every(([id]) => stack.children?.some(c => c.id === id))) {
    return div().flex_none().font_medium().child(title);
  }
  return h_flex().flex_none().gap(2).ml(-7).children(TABS.map(([id, label]) =>
    div().id(id).h(22).px(7).flex().items_center().rounded(6).cursor_pointer().font_medium()
      .text_color(label === title ? t.foreground : t.dim).when(label === title, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).on_click(() => run("layout.select", { stack: STACK, child: id })).child(label)));
}
