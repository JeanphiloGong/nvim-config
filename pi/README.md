# Pi in tmux

Pi reads its own tmux session, window and pane before each request. Ask it where it is, to start a service in a named window, or to start one on the right. The service runs in the foreground of its own shell and the current pane keeps focus. Switch to the service to read its output, interact with it or press `Ctrl+C`.

## Setup

Run once after cloning these dotfiles. In an open pi session, run `/reload`.

```sh
mkdir -p ~/.pi/agent/extensions
ln -s ~/.config/nvim/pi/extensions/tmux.ts ~/.pi/agent/extensions/tmux.ts
ln -s ~/.tmux/plugins/tmux-agentdock/pi/agentdock.ts ~/.pi/agent/extensions/agentdock.ts
```

The `tmux_start` tool defaults to a new window in the same session. It reports the resulting tmux address and checks for an existing window or tagged pane with the same name before launching. Service readiness can be checked separately. The extension activates when pi runs inside tmux.
