#!/bin/sh
# dotfiles のシンボリックリンクを冪等に張る。
# 既存の実体ファイルや別リンクは上書きせず警告に留める
# （リンクが外れたまま実体が二重管理される事故の検出を兼ねる）。
set -eu

DOTFILES="$(cd "$(dirname "$0")" && pwd)"

link() {
  src="$DOTFILES/$1"
  dst="$2"
  mkdir -p "$(dirname "$dst")"
  if [ -L "$dst" ]; then
    if [ "$(readlink -f "$dst")" = "$(readlink -f "$src")" ]; then
      echo "ok:   $dst"
    else
      echo "WARN: $dst は別の場所 ($(readlink "$dst")) を指している。確認して張り直すこと"
    fi
    return
  fi
  if [ -e "$dst" ]; then
    echo "WARN: $dst に実体ファイルがある。dotfiles と二重管理になるため、内容を確認して symlink に置き換えること"
    return
  fi
  ln -s "$src" "$dst"
  echo "link: $dst -> $src"
}

# zsh は .zshenv が ZDOTDIR=~/dotfiles/zsh を設定するため、リンクはこれ1本で足りる
link zsh/.zshenv "$HOME/.zshenv"

link vim/.vimrc "$HOME/.vimrc"
link git/.gitconfig "$HOME/.gitconfig"

link claude/CLAUDE.md "$HOME/.claude/CLAUDE.md"
link claude/settings.json "$HOME/.claude/settings.json"
link claude/keybindings.json "$HOME/.claude/keybindings.json"
# 公開しないルールは *.local.md にして .gitignore で外す（この Mac にだけ残る）
link claude/rules "$HOME/.claude/rules"
for skill in "$DOTFILES"/claude/skills/*/; do
  link "claude/skills/$(basename "$skill")" "$HOME/.claude/skills/$(basename "$skill")"
done

# Ghostty は XDG ではなく Application Support 配下を読む
link ghostty/config "$HOME/Library/Application Support/com.mitchellh.ghostty/config"

link herdr/config.toml "$HOME/.config/herdr/config.toml"
# Herdr デスクトップ版はリンク越しの編集を見張らない。dotfiles 側を直したら layout.switch で切り替え直して読み直す
link herdr-app/mods/inbox "$HOME/.config/herdr-app/mods/inbox"
link herdr-app/mods/inbox-toast "$HOME/.config/herdr-app/mods/inbox-toast"
link herdr-app/mods/agents-bg "$HOME/.config/herdr-app/mods/agents-bg"
link herdr-app/mods/code-changes "$HOME/.config/herdr-app/mods/code-changes"
link herdr-app/mods/git-log "$HOME/.config/herdr-app/mods/git-log"
link herdr-app/mods/pr-board "$HOME/.config/herdr-app/mods/pr-board"
link herdr-app/layouts/main-inbox.json "$HOME/.config/herdr-app/layouts/main-inbox.json"
# settings.json はアプリ自身もズームや設定画面の操作で書き直す。リンク越しに書くのでリンクは外れない
link herdr-app/settings.json "$HOME/.config/herdr-app/settings.json"
link herdr-app/themes/ghostty.json "$HOME/.config/herdr-app/themes/ghostty.json"
# 手を入れた keys.json は、アプリの更新で新しい既定のキーが足されないので、要るものは手で足す
link herdr-app/keys.json "$HOME/.config/herdr-app/keys.json"
link mise/config.toml "$HOME/.config/mise/config.toml"
link ccstatusline/settings.json "$HOME/.config/ccstatusline/settings.json"

# Karabiner は設定ファイルを置き換えて保存しファイル単位の symlink を壊すため、ディレクトリごとリンクする
link karabiner "$HOME/.config/karabiner"

link zed/settings.json "$HOME/.config/zed/settings.json"
link zed/keymap.json "$HOME/.config/zed/keymap.json"
link zed/themes/allure.json "$HOME/.config/zed/themes/allure.json"

# user 情報などマシンローカルの git 設定は untracked の .gitconfig.local に置く
if [ ! -f "$DOTFILES/git/.gitconfig.local" ]; then
  cat > "$DOTFILES/git/.gitconfig.local" <<'EOF'
[user]
	name =
	email =
EOF
  echo "init: git/.gitconfig.local を作成した。user 設定を記入すること"
fi

# 公開リポジトリへの秘密情報の混入をコミット前に止める。グローバルにすると他リポジトリのフックを上書きするので、このリポジトリに限る
git -C "$DOTFILES" config core.hooksPath hooks && echo "ok:   git hooks"

# symlink 先の mise 設定は trust しないと読み込まれない
if command -v mise >/dev/null 2>&1; then
  mise trust "$DOTFILES/mise/config.toml" >/dev/null 2>&1 && echo "ok:   mise trust"
fi
