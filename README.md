# dotfiles

## セットアップ

新しい Mac では次の順に進める。`install.sh` は mise があるときだけ `mise trust` を実行し、コミット前の検査は mise で入れる gitleaks を使うので、`brew bundle` を先に済ませる。

```sh
# 1. Homebrew
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
# 今のシェルだけで brew を使えるようにする（~/.zprofile には書かない。PATH は install.sh の後に dotfiles の .zprofile が通す）
eval "$(/opt/homebrew/bin/brew shellenv)"

# 2. dotfiles と、Brewfile のツール・アプリ
git clone https://github.com/ytanto/dotfiles.git ~/dotfiles
brew bundle --file=~/dotfiles/Brewfile

# 3. シンボリックリンク（Karabiner-Elements はこの後で初めて起動する）
~/dotfiles/install.sh
# ここでターミナルを開き直す（dotfiles の .zshenv・.zprofile を読み込ませるため）

# 4. mise のランタイム・CLI
mise install

# 5. Claude Code（公式インストーラーが ~/.local/bin に入れる）
curl -fsSL https://claude.ai/install.sh | bash
```

Karabiner-Elements を `install.sh` より先に起動すると、`~/.config/karabiner` が実体のディレクトリとして作られ、リンクを張れない（`WARN` が出る）。その場合は中身を確かめてから消し、`install.sh` を流し直す。

`install.sh` はシンボリックリンクを冪等に張る。既存の実体ファイルや別の場所を指すリンクは上書きせず警告するので、警告が出たら内容を確認して手で解消する(リンク外れによる設定の二重管理の検出も兼ねているため、定期的に再実行してよい)。

リンク対象:

| 対象 | リンク先 |
| --- | --- |
| zsh | `~/.zshenv` のみ(`ZDOTDIR=~/dotfiles/zsh` を設定するため他は不要) |
| vim | `~/.vimrc` |
| git | `~/.gitconfig` |
| Claude Code | `~/.claude/` 配下の settings.json / CLAUDE.md / keybindings.json / skills |
| Ghostty | `~/Library/Application Support/com.mitchellh.ghostty/config` |
| herdr | `~/.config/herdr/config.toml` |
| mise | `~/.config/mise/config.toml`(trust も実行する) |
| Zed | `~/.config/zed/` 配下の settings.json / keymap.json / themes |
| ccstatusline | `~/.config/ccstatusline/settings.json` |
| Karabiner-Elements | `~/.config/karabiner`(ディレクトリごと) |

### コミット前の秘密情報チェック

公開リポジトリなので、`install.sh` がこのリポジトリにだけ `core.hooksPath = hooks` を設定し、コミット前に `hooks/pre-commit` が gitleaks でステージ済みの変更を検査する。検出したとき、または gitleaks が見つからないときはコミットを止める。

### git ユーザー設定(初回のみ)

`install.sh` が `git/.gitconfig.local`(untracked)の雛形を作るので、user.name / user.email を記入する。マシンローカルにしたい git 設定はこのファイルに書く。

### ツール

ランタイム・CLI ツールは mise を優先して管理する(グローバル設定は `mise/config.toml`、プロジェクトごとのバージョンは各リポジトリの `mise.toml`)。mise で扱えないものだけ Homebrew を使い、`Brewfile` に載せる。

brew で入れたものを増減したら `brew bundle dump --file=~/dotfiles/Brewfile --force` で書き出し直し、vscode / go / cargo / npm の行(各ツール側で管理する)は消してからコミットする。

### 外部のスキル

dotfiles で管理する `claude/skills/` のほかに、公開されているスキルを `~/.agents/skills/` に入れて使っている（`npx skills` が入れ、`~/.claude/skills/` からリンクする）。選ぶ画面では、エージェントに Claude Code を含める（含めないと `~/.claude/skills/` からのリンクが張られない）。

### Google の MCP

Gmail・Drive・Calendar・Sheets は、Google 公式の MCP サーバーを `google-gmail`・`google-drive`・`google-calendar`・`google-sheets` の名前で、Claude Code のユーザーの範囲（`~/.claude.json`。dotfiles には無い）に登録する。接続先は各サーバーの `/mcp/v1self`。使い方の決まりは `claude/CLAUDE.md` にある。

- OAuth の権限は読むだけに絞る（Calendar は予定の作成に要る分まで、Sheets は書き込みまで）。残る書き込みのツールは `claude/settings.json` の deny で塞ぐ
- クライアントのシークレットとトークンは Claude Code がキーチェーンに持つ。dotfiles には入れない
- 社外のデータを読むときの確認の画面は、Workspace の管理の設定（エージェントの「組織外のデータへのアクセス」が「ユーザーの承認を必須にする」）で出る
- 4 つの登録の `oauth.authServerMetadataUrl` は、`claude/google-oauth-offline.json` を commit の SHA を固定した URL で指す
  - Claude Code は Google のログインに `access_type=offline` を付けないため、リフレッシュトークンが出ず、1 時間ごとにつなぎ直しが要っていた（anthropics/claude-code#103778）。この JSON は Google の公開の情報のうち、ログインの URL にこの引数を足しただけのもの
  - SHA を固定するのは、トークンを送る先もこの JSON が決めるため。中身を変えたら、URL の SHA も差し替える。Claude Code が直ったら、この設定と JSON を外す

### macOS 設定

```sh
# KeyRepeat
defaults write -g InitialKeyRepeat -int 12 # normal minimum is 15 (225 ms)
defaults write -g KeyRepeat -int 1 # normal minimum is 2 (30 ms)
defaults write -g ApplePressAndHoldEnabled -bool false
```
