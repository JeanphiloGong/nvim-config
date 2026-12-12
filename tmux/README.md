# tmux

本目录包含 tmux 模板、Codex pane 辅助脚本、Language Coach，以及旧
tmux 编排状态 helper。完整 agent 编排和 dashboard 已迁移到独立
ApiaryDeck 项目。

新服务器最短安装路径（Linux）：

```sh
# Linux
ln -sf ~/.config/nvim/tmux/.tmux.conf ~/.tmux.conf
# WSL
ln -sf ~/.config/nvim/tmux/.tmux.conf.wsl ~/.tmux.conf
tmux source ~/.tmux.conf
```

WSL 使用 `tmux/.tmux.conf.wsl` 替换上面的配置路径。

启动 tmux 后使用当前 prefix：`Ctrl-a`。Linux profile 的 Codex 菜单是
`<prefix> + M`，WSL profile 使用 `<prefix> + C`；其余 Codex 快捷键一致。

## 常用快捷键

| 快捷键 | 作用 |
| --- | --- |
| `<prefix> + M`（Linux）/ `<prefix> + C`（WSL） | 打开 `Agents / Codex / Orch` 菜单。 |
| `<prefix> + J` | 跳回最近一次完成的 Codex pane。 |
| `<prefix> + f` | 右侧分屏并使用当前 pane 的有效 thread ID 执行 `codex fork`。 |
| `<prefix> + F` | 下方分屏并使用当前 pane 的有效 thread ID 执行 `codex fork`。 |
| `<prefix> + e` | 打开 Language Coach 编辑器，可选填写上下文。 |
| `<prefix> + H` | 打开 Language Coach 历史。 |
| `<prefix> + T` | 设置当前 pane 标签。 |
| `<prefix> + W` | 重命名当前 window。 |
| `<prefix> + G` | 在当前 pane 路径打开 popup shell。 |
| `<prefix> + b` | 复制当前 Git 分支名到剪贴板或 tmux buffer。 |
| `<prefix> + <` | 当前 window 左移。 |
| `<prefix> + >` | 当前 window 右移。 |

## Language Coach

Both tmux profiles already declare the Language Coach TPM plugin and vault.

```tmux
set -g @plugin 'JeanphiloGong/tmux-language-coach'
set -g @language_coach_obsidian_vault "$HOME/Documents/Obsidian Vault"
```

After reloading tmux, press `<prefix> + I` in TPM to install it. The plugin
provides `<prefix> + e` for the editable input popup and `<prefix> + H` for
read-only history. In the editor, write the sentence in `[input]` and add
optional details in `[context]`.

The plugin reads the API settings from:

```sh
~/.config/tmux-language-rewrite/language.env
```

It writes successful translations to `~/.tmux-language-history`. When the
Obsidian vault option is configured, entries are saved in
`Knowledge/English/YYYY/YYYY-MM-DD.md`. Full behavior and manual export steps
are documented in the [Language Coach repository](https://github.com/JeanphiloGong/tmux-language-coach/blob/main/README.md).

## 编排

当前有三层相关能力：

- `tmux-orch`：小型 tmux + jq 状态层，记录 pane/window handoff。
- `tmux-agent-orch`：旧 Mini Kanban 编排试点状态机，保留 CLI fallback。
- `ApiaryDeck`：独立 agent orchestration runtime 和 Web dashboard。

建议阅读顺序：

- runtime wrappers 和 skill roles：[docs/orchestration-runtime.md](docs/orchestration-runtime.md)
- tmux-orch 状态层：[docs/tmux-orch.md](docs/tmux-orch.md)
- Mini Kanban pilot：[docs/agent-orch-mini-kanban-pilot.md](docs/agent-orch-mini-kanban-pilot.md)
- ApiaryDeck runtime：独立 ApiaryDeck checkout

## Codex 集成

Codex notify 记录完成的 turn，并支持快速跳回。tmux-resurrect/continuum
还会保存每个 Codex pane 的 thread id，并把恢复命令改写为
`codex resume <thread_id>`；恢复后会校验 `state_5.sqlite` 和 rollout 文件并
重建 pane/global cache，因此 `f`、`F`、`J` 不需要等待下一次 notify。

安装 hook：

```sh
mkdir -p ~/.local/bin
ln -sf ~/.config/nvim/tmux/bin/codex-tmux-notify ~/.local/bin/codex-tmux-notify
ln -sf ~/.config/nvim/tmux/bin/codex-tmux-fork-current ~/.local/bin/codex-tmux-fork-current
chmod +x ~/.local/bin/codex-tmux-notify
```

详细文档：

- Codex notify 和跳回：[docs/codex-notify.md](docs/codex-notify.md)

## 状态栏

当前 tmux 模板使用两行状态栏：

- 第 1 行左侧：`session_name + session_id`
- 第 1 行右侧：`CPU | RAM | time`
- 第 2 行左侧：当前 pane 路径的 Git 分支和 dirty/ahead/behind 标记
- 第 2 行右侧：Codex、Language Coach 和短编排反馈共用的消息槽

状态栏只显示缓存；`bin/tmux-status-worker` 每个 tmux server 运行一份，每 10 秒更新 CPU/RAM 和可见 pane 的 Git 信息，每 5 秒调度不重叠的 Codex 快照，每分钟检查自动保存。切换项目后 Git 信息最迟在下一次采样更新。

## 安装与平台说明

- 完整 docs 索引：[docs/README.md](docs/README.md)
- tmux 3.6 源码安装：[docs/tmux-install.md](docs/tmux-install.md)
- Windows / WSL 剪贴板：[docs/windows-wsl-clipboard.md](docs/windows-wsl-clipboard.md)

### WezTerm 精确鼠标选择

在 WezTerm 中将 `bypass_mouse_reporting_modifiers` 设为 `ALT` 后，
`Shift + 鼠标拖动`会由 tmux 逐字符选择，并通过 OSC 52 复制；pane 持续输出
不会清除该选区。`Alt + 鼠标拖动`保留为 WezTerm 原生选择备用。

### Linux SSH 剪贴板

在远端使用本仓库时，Neovim 会在 SSH 会话中自动使用 OSC 52，tmux 的
copy-mode `y` 也会通过 OSC 52 把内容发送到客户端终端，不依赖远端的
`xclip` 或 `wl-copy`。更新后执行 `tmux source-file ~/.tmux.conf`，并重新
打开 Neovim。

## 脚本地图

| 脚本 | 作用 |
| --- | --- |
| `bin/tmux-agent-orch` | Mini Kanban 编排状态机。 |
| `bin/orch` | tmux-orch Phase A 状态 helper。 |
| `bin/codex-tmux-notify` | Codex notify hook 集成。 |
| `bin/codex-tmux-fork-current` | 把当前 Codex thread fork 到新 pane。 |
| `bin/codex-tmux-resurrect-state` | 保存并恢复 Codex pane/thread cache。 |
| `bin/codex-tmux-resurrect` | 快照并恢复 Codex thread。 |
| Language Coach plugin | English rewrite popup, history and Obsidian export. |

## 验证

修改 tmux helpers 后优先运行：

```sh
tmux/test/codex-tmux-fork-current-smoke.sh
tmux/test/codex-tmux-resurrect-smoke.sh
tmux/test/tmux-language-rewrite-smoke.sh
tmux/test/tmux-language-input-smoke.sh
tmux/test/tmux-agent-orch-smoke.sh
tmux/test/codex-tmux-resurrect-state-smoke.sh
```
