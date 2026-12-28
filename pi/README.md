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

`tmux_start` defaults to `smart`. Each launch balances a grid within the largest usable contiguous group of Pi and its own service panes. The grid uses the group's aspect ratio and keeps at least 48 columns and 14 rows per pane. Earlier columns get fewer panes when the count is uneven, usually giving Pi more space.

For example, a 104 by 52 area fits Pi and five services in two columns of three. The sixth service gets a named window in the same session. A zoomed window also sends new services to a named window.

Manual panes, services owned by another Pi pane and services without an owner tag form boundaries. Their dimensions stay unchanged. Closing a pane leaves resizing to tmux until the next smart launch.

Explicit `right` and `down` split Pi itself without the size guard. `window` always opens a named window. The tool rejects duplicate window or service names and reports the resulting tmux address. Check service readiness separately.
