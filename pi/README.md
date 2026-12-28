# Pi in tmux

Pi reads its tmux location before each request. Ask it to start a service in a pane or a named window. The service runs in the foreground of its own shell and the current pane keeps focus. Switch to the service to read its output, interact with it or press `Ctrl+C`.

## Setup

Run once after cloning these dotfiles. In an open pi session, run `/reload`.

```sh
mkdir -p ~/.pi/agent/extensions
ln -s ~/.config/nvim/pi/extensions/tmux.ts ~/.pi/agent/extensions/tmux.ts
ln -s ~/.tmux/plugins/tmux-agentdock/pi/agentdock.ts ~/.pi/agent/extensions/agentdock.ts
```

## Service placement

`tmux_start` defaults to `smart`. It splits the largest usable pane in the current window belonging to Pi or a service started from this Pi pane. Like Neovim's `gd`, it favors adding a row when there are more columns, or a column when there are more rows. With equal counts it splits wide panes to the right and others down.

Each half must fit at least 48 columns and 14 rows. If neither direction fits any eligible pane or the window is zoomed, Pi opens a named window in the same session. Existing layouts are not retiled. Services created before this update have no owner tag and are skipped.

Explicit `right` and `down` split Pi itself without the size guard. `window` always opens a named window. The tool rejects duplicate window or service names and reports the resulting tmux address. Check service readiness separately.
