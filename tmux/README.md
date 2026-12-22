# tmux

This directory contains tmux templates and local utilities. Agent conversation
management is maintained in the separate [tmux-agentdock](https://github.com/JeanphiloGong/tmux-agentdock)
plugin. The [Language Coach plugin](https://github.com/JeanphiloGong/tmux-language-coach)
provides English rewrites and history. System status sampling and orchestration
helpers live in this configuration.

新服务器最短安装路径（Linux）：

```sh
# Linux
ln -sf ~/.config/nvim/tmux/.tmux.conf ~/.tmux.conf
# WSL
ln -sf ~/.config/nvim/tmux/.tmux.conf.wsl ~/.tmux.conf
tmux source ~/.tmux.conf
```

WSL 使用 `tmux/.tmux.conf.wsl` 替换上面的配置路径。

启动 tmux 后使用当前 prefix：`Ctrl-a`。Linux profile 的 AgentDock 菜单是
`<prefix> + M`，WSL profile 使用 `<prefix> + C`；其余 agent 快捷键一致。

## 常用快捷键

| 快捷键 | 作用 |
| --- | --- |
| `<prefix> + M`（Linux）/ `<prefix> + C`（WSL） | 打开 AgentDock 最近完成的 Codex / Pi 会话菜单。 |
| `<prefix> + J` | 跳回最近一次仍然有效的 Codex / Pi 会话。 |
| `<prefix> + f` | 在右侧从当前 Codex 或 Pi 会话创建独立 fork。 |
| `<prefix> + F` | 在下方从当前 Codex 或 Pi 会话创建独立 fork。 |
| `<prefix> + e` | 打开 Language Coach 编辑器，可选填写上下文。 |
| `<prefix> + H` | 打开 Language Coach 历史。 |
| `<prefix> + T` | 设置当前 pane 标签。 |
| `<prefix> + W` | 重命名当前 window。 |
| `<prefix> + G` | 在当前 pane 路径打开 popup shell。 |
| `<prefix> + b` | 复制当前 Git 分支名到剪贴板或 tmux buffer。 |
| `<prefix> + <` | 当前 window 左移。 |
| `<prefix> + >` | 当前 window 右移。 |

## AgentDock

AgentDock is installed as a separate TPM plugin. It owns `f`, `F`, `J`, and the
profile-specific menu key. Configure Codex and Pi adapters in the plugin
repository; this checkout does not contain the plugin's runtime files.

For local development, use the plugin checkout directly:

```tmux
run-shell '/absolute/path/to/tmux-agentdock/agentdock.tmux'
```

The current profile declarations already select `M` on Linux and `C` on WSL.
AgentDock history is stored in `~/.tmux-agentdock-history.json`.

### Pi restart recovery

Both profiles opt in to AgentDock's tmux-resurrect integration. Install a
plugin revision with `pi-save` and `pi-resume`, link its Pi extension, and
make `agentdock` and `pi` available in restored shells. Reload the profile
and run `/reload` in existing Pi sessions. Save with `Ctrl-a` then `Ctrl-s`
before restarting. Continuum also saves layouts every 15 minutes.

`bin/tmux-resurrect-save` runs the existing Codex save hook first, then adds
Pi records to the same private layout. Each registered Pi session is matched
by tmux session, window index, pane index, directory and session file ID.
On restore, tmux-resurrect uses the fixed `agentdock pi-resume` strategy to
open the original file in the new pane. This works for multiple sessions in
the same project, independently of the 12-entry navigation history.

Only saves made with the new hook contain these records. Missing directories,
changed IDs and unavailable files prevent automatic resume. Use `pi --resume`
to pick a conversation manually. Keep the layout and session files local to
their host. Restoring a conversation does not restart an interrupted task.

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

## Codex compatibility

The old Codex-only helper scripts remain in this repository for compatibility
with existing layouts and tests. New installations should use AgentDock for
Codex notify, fork, jump, and menu behavior. See
[docs/codex-notify.md](docs/codex-notify.md) for the migration boundary.

Codex recovery continues to use its own thread cache and restore hooks.
The shared layout save hook preserves the Codex resume commands.

## 状态栏

当前 tmux 模板使用两行状态栏：

- 第 1 行左侧：`session_name + session_id`
- 第 1 行右侧：`CPU | RAM | time`
- 第 2 行左侧：当前 pane 路径的 Git 分支和 dirty/ahead/behind 标记
- 第 2 行右侧：AgentDock、Language Coach 和短编排反馈共用的消息槽

WSL 使用 AgentDock 的 `status` 模式。Codex 或 Pi 完成后，第二行显示本地完成时间（`[HH:MM:SS]`）、会话名、窗口和窗格编号、工作目录名及回复首行（最多 80 个字符）。时间和摘要保持不变，直到下一条消息覆盖。所有连接到该 tmux 服务的客户端都能看到摘要，不会弹窗。此功能需要安装支持 `status` 模式的 AgentDock。

状态栏只显示缓存；`bin/tmux-status-worker` 每个 tmux server 运行一份，每 10 秒更新 CPU/RAM 和可见 pane 的 Git 信息，每 5 秒调度不重叠的 Codex 快照，每分钟检查自动保存。切换项目后 Git 信息最迟在下一次采样更新。

## 安装与平台说明

- 完整 docs 索引：[docs/README.md](docs/README.md)
- tmux 3.6 源码安装：[docs/tmux-install.md](docs/tmux-install.md)
- Windows / WSL 剪贴板：[docs/windows-wsl-clipboard.md](docs/windows-wsl-clipboard.md)

### Windows Terminal 中打开链接

在 WSL tmux 中用 `Alt + 左键` 点击 HTTP/HTTPS 超链接或单行网址，通过 WSL 的
`google-chrome` 打开。需安装 Python 3 和 Linux Chrome。`Ctrl + 左键` 仍由 Windows Terminal 处理。

### WezTerm 精确鼠标选择

在 WezTerm 中将 `bypass_mouse_reporting_modifiers` 设为 `ALT` 后，
`Shift + 鼠标拖动`会由 tmux 逐字符选择，并通过 OSC 52 复制；pane 持续输出
不会清除该选区。`Alt + 鼠标拖动`保留为 WezTerm 原生选择备用。
在 copy-mode 中按 `y` 复制会清除选区并停留在当前位置；按 `q` 返回实时画面。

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
| AgentDock plugin | External runtime for Codex/Pi fork, history, navigation, and hooks. |
| `bin/codex-tmux-*` | Legacy Codex-only compatibility helpers. |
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
