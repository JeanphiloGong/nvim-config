---
name: nvim-machine-bootstrap-skill
description: "v0.2.1 - Bootstrap or migrate this Neovim and tmux workspace on Linux or WSL, including public AgentDock installation, Pi session recovery, Codex notify integration, profile-aware configuration links, and verification."
---

# Nvim Machine Bootstrap Skill

## Overview

Turn a clean Linux or WSL clone of this repository into the maintained Neovim
and tmux workstation without overwriting an existing user configuration or
silently weakening version requirements. The repository configuration is the
source of truth; this skill verifies it before making machine changes.

## When to Use

- A user has cloned this repository on a new Linux or WSL machine and wants the
  full editor and tmux environment ready to use.
- A user is moving the workstation to another Linux or WSL server and needs to
  decide which configuration, Codex data, and tmux state should be recreated.
- Neovim starts with missing plugins, LSPs, tmux plugins, or required external
  tools after a clone.
- A user asks which host dependencies this repository requires before setup.

**When NOT to use:** a one-off Neovim plugin change, a project-specific
language toolchain unrelated to this repository, macOS or native Windows
setup, or replacing an existing Neovim configuration without explicit
approval.

## Scope and Inputs

The supported target is Linux on Debian/Ubuntu, Fedora/RHEL, or Arch, including
WSL distributions, using the standard `~/.config/nvim` location. Read
`references/linux-environment-matrix.md` for the current dependency matrix and
distribution-specific package guidance.

Before changing the machine, collect:

- repository root and current Git state;
- distro, architecture, shell, WSL state, and whether the session can use
  `sudo`;
- installed versions of Neovim, tmux, Node, .NET, and the required commands;
- whether `~/.config/nvim` or `~/.tmux.conf` already exists;
- the selected tmux profile: `tmux/.tmux.conf` on Linux or
  `tmux/.tmux.conf.wsl` on WSL;
- whether this is a fresh setup or a migration, and whether old Codex threads
  must remain resumable on the new host;
- whether the new host uses the standard home and config paths expected by the
  tmux templates;
- whether the user wants optional Mermaid, Codex/tmux integration, and
  Language Coach setup.

Do not guess a Git identity, an API key, a Codex login, or a replacement for an
existing configuration.

## Operating Loop

1. Read the repository contract.
   - Read `AGENTS.md`, `README.md`, `lua/plugins/*.lua`, both checked-out tmux
     profiles, and the Linux environment matrix.
   - When Codex/tmux integration is selected, also read
     `../../../tmux/docs/codex-notify.md` before changing machine state.
   - Derive the required LSPs and external commands from the checked-out
     configuration rather than from an old setup report.
2. Inspect the host without changing it.
   - Identify the Linux distribution from `/etc/os-release`, the architecture
     from `uname -m`, and WSL from `WSL_DISTRO_NAME` or `/proc/version`.
   - Require Neovim 0.12 or newer, a current Node LTS, tmux, build tools,
     Git, search tools, archives, and .NET SDK 8 for the configured C# LSP.
3. Present one concrete setup plan.
   - Separate required packages, optional integrations, configuration links,
     and user-owned secret or login steps.
   - State every `sudo`, global package installation, network clone/download,
     symlink, and configuration-file mutation before performing it.
   - Get confirmation when the request did not already authorize those machine
     changes.
4. Install the required host dependencies.
   - Use the package guidance for the detected distribution.
   - If the package manager cannot provide Neovim 0.12 or a current Node LTS,
     use the current official upstream installation instructions after
     confirming the download source and architecture.
   - Install .NET SDK 8 before allowing Mason to install `csharp_ls@0.15.0`.
5. Link the repository safely.
   - If the clone is already `~/.config/nvim`, leave it in place.
   - Otherwise create `~/.config/nvim` as a symlink only when the destination
     is absent. Stop and ask if it already exists or is not the same target.
   - Select `tmux/.tmux.conf.wsl` only on WSL; otherwise select
     `tmux/.tmux.conf`. Record the selected profile before linking it to
     `~/.tmux.conf`.
   - Create that tmux symlink only when the destination is absent. If the
     existing target does not resolve to the selected tracked profile, stop and
     ask. The tmux configuration expects the standard Neovim path.
6. Bootstrap editor and tmux content.
   - Start Neovim interactively, run `:Lazy sync`, wait for it to finish, then
     restart Neovim.
   - Let the non-headless Mason setup install the configured LSPs. Use `:Mason`
     to inspect and retry an individual package only after the initial pass.
   - Install the external Mermaid tools when that integration is selected.
   - Clone `tmux-plugins/tpm` into `~/.tmux/plugins/tpm` only when it is
     absent. Start the tmux server, source the selected `~/.tmux.conf`, run
     `~/.tmux/plugins/tpm/bin/install_plugins`, then source the config again.
   - The profiles declare the public `JeanphiloGong/tmux-agentdock` plugin.
     Install it through TPM; do not clone it into a machine-specific path or
     add an absolute runtime path to the tracked tmux profile.
   - When Pi is selected, create `~/.pi/agent/extensions/` and link the repo's
     `~/.config/nvim/pi/extensions/tmux.ts` to `~/.pi/agent/extensions/tmux.ts`.
     Keep an existing link that resolves to the repo file. If another file or
     link occupies the destination, stop and ask before replacing it.
     Run `/reload` in Pi inside tmux. See `../../../pi/README.md` for setup.
   - Install AgentDock's Pi integration from its TPM checkout by linking
     `~/.tmux/plugins/tmux-agentdock/pi/agentdock.ts` to
     `~/.pi/agent/extensions/agentdock.ts`, and expose
     `~/.tmux/plugins/tmux-agentdock/bin/agentdock` as `agentdock` on Pi's PATH.
   - For Pi restart recovery, check that the installed AgentDock supports
     `pi-save` and `pi-resume`. Both `agentdock` and `pi` must resolve in
     restored shells. See `../../../tmux/README.md` for the save workflow.
7. Configure optional user-owned integrations separately.
   - AgentDock's Linux profile uses `prefix + M`; its WSL profile uses
     `prefix + C`. Both profiles use `prefix + f/F` for right/down fork and
     `prefix + J` for the most recent live Codex or Pi conversation.
   - The public plugin requires tmux 3.2+, Python 3.10+ with SQLite support,
     Codex CLI for Codex panes, and Pi 1.10.0+ for Pi panes.
   - Configure Codex's `notify` command to the installed public plugin hook:
     `$HOME/.tmux/plugins/tmux-agentdock/bin/agentdock-codex-notify`. Use the
     actual absolute path in `~/.codex/config.toml` and preserve other hooks.
   - Configure Pi by linking `pi/agentdock.ts` into
     `~/.pi/agent/extensions/` and the `agentdock` executable into a directory
     on Pi's PATH. Run `/reload` after changing the extension.
   - AgentDock history is machine-local at `~/.tmux-agentdock-history.json`.
     It contains navigation metadata only; do not copy it as a Codex session
     migration mechanism.
   - Both profiles share a layout save hook for Codex and Pi. Preserve the
     Codex restore hooks and the fixed `agentdock-pi` restore rule. Never
     infer a Pi session from the most recent file in a project.
   - Language Coach requires the user to fill its external environment file;
     never place an API key in this repository or print it in output.
8. Verify the finished workstation and report any deferred items.
   - Run the verification checklist below and distinguish a working baseline
     from optional integrations the user chose not to configure.

## Migration Runbook

Use this runbook when the target is another server rather than a clean install.
The repository expects `~/.config/nvim` as the standard path. Keep that path on
the new host, or create a safe symlink to the clone; do not edit every tmux
command to follow a machine-specific checkout path. The tmux hooks also use
`~/.config/nvim/tmux/bin/...` directly.

1. Recreate the host baseline: Neovim 0.12+, tmux 3.2+, Node LTS, Python
   3.10+ with SQLite support, TPM, the authenticated Codex CLI when selected,
   Pi 1.10.0+ when selected, and the configured language toolchains.
2. Link exactly one profile to `~/.tmux.conf`: use
   `tmux/.tmux.conf.wsl` on WSL and `tmux/.tmux.conf` on native Linux. Source
   it and install TPM plugins before checking Codex or Pi behavior. The public
   `JeanphiloGong/tmux-agentdock` plugin is installed by TPM.
3. Install and authenticate Codex CLI on the new host. Set the absolute
   `notify` path in `~/.codex/config.toml` to
   `~/.tmux/plugins/tmux-agentdock/bin/agentdock-codex-notify` after expanding
   `$HOME`. Never copy a Codex credential as a substitute for login.
4. When Pi is selected, recreate the `tmux.ts` service extension link from
   step 6 on the new host. For AgentDock, also recreate
   `~/.pi/agent/extensions/agentdock.ts` and `~/.local/bin/agentdock`.
   Ensure `~/.local/bin` is on the environment inherited by Pi, then run
   `/reload`.

When the new host uses a different home directory, preserve the standard
`~/.config/nvim` and `~/.codex` locations where possible. If a custom
`CODEX_HOME` or `CODEX_SQLITE_HOME` is required, export it before starting
Codex and verify both the database and rollout paths; do not assume that a
copied database with old absolute paths is portable.

## Decision Points

- If the host is not a supported Linux distribution, stop after reporting the
  discovered state. Do not apply Linux package commands to another platform.
- If `WSL_DISTRO_NAME` is set or `/proc/version` identifies Microsoft/WSL, use
  only `tmux/.tmux.conf.wsl`; otherwise use only `tmux/.tmux.conf`. Never merge
  the two profiles or install Windows-only clipboard tools on Linux.
- If `~/.config/nvim` or `~/.tmux.conf` exists and is not this clone's intended
  target, stop before overwriting, moving, or unlinking it.
- If a package manager provides an older Neovim, do not accept it merely
  because `nvim` exists. Install an official 0.12+ build and verify its path.
- If .NET SDK 8 is unavailable, stop before Mason's C# installation and report
  that the pinned `csharp_ls@0.15.0` needs that SDK. Do not silently substitute
  a different LSP or SDK.
- If a plugin or Mason installation needs time, keep its owning Neovim session
  open until completion. Do not terminate it with an arbitrary timed
  headless command.
- If optional integrations require credentials or account login, create only
  their non-secret local structure and leave credential entry to the user.
- If this is a migration and old Codex threads are requested but the matching
  database or rollout files are absent, report that limitation and complete a
  fresh setup; do not invent thread records or copy credentials blindly.
- If an old tmux resurrect snapshot contains machine-specific paths, keep it
  out of the new host's active restore directory and generate a new snapshot
  after the new profile is loaded.
- If Codex uses a nondefault state directory, require the matching
  `CODEX_SQLITE_HOME` in the environment inherited by the tmux server before
  verifying snapshots; do not infer a directory from rollout filenames.

## Common Rationalizations

| Rationalization | Reality |
| --- | --- |
| "The README package list is enough." | Plugin specs and tmux scripts are the current dependency contract; inspect them before installing. |
| "I can replace an existing config to finish quickly." | A workstation configuration is user data. Stop on a target conflict and ask. |
| "Any Neovim or .NET version will work." | This config requires Neovim 0.12+ and pins its C# LSP for .NET 8. |
| "A short headless wait proves Mason installed." | It can interrupt asynchronous downloads and create a false failure. Wait for completion or use the package's completion signal. |
| "Optional API features can use placeholder credentials." | Placeholders create broken flows and encourage secrets in the repository. Leave user-owned credentials unset. |
| "The Linux and WSL tmux files are interchangeable." | Their clipboard integration and AgentDock menu bindings differ; link exactly one profile based on the detected host. |
| "Copying the old tmux snapshot preserves the workstation." | Resurrect snapshots contain old pane paths and commands; generate a new snapshot after migration. |
| "A thread ID is enough to resume Codex." | `codex resume` also needs the matching `state_5.sqlite` record and rollout file at a valid path. |
| "Pulling the repository restores sessions from another host." | Recovery uses machine-local Codex database and rollout files; Git only distributes the helper and tmux configuration. |

## Red Flags

- The repository was linked over an existing directory or `.tmux.conf`.
- `nvim --version` is below 0.12, but setup continues anyway.
- Mason packages are claimed installed without opening `:Mason` or checking
  the executable and LSP state.
- A command pipes an unverified remote script into a shell.
- A skill action modifies `lazy-lock.json`, a user Git config, or a secret file
  without a direct reason and user approval.
- tmux is declared ready without recording the selected profile, sourcing it,
  and checking TPM plugin installation.
- AgentDock is declared in the profile but TPM installation or the public
  plugin's `f/F/J/M|C` bindings are not verified.
- Pi is declared integrated without checking the extension path and the
  `agentdock` executable inherited by Pi.
- Codex notify is declared ready without checking the user's configured
  `notify` path and one validated completion event.
- Legacy Codex recovery is declared ready without checking both resurrect
  hooks and a nonempty snapshot from an active Codex pane.

## Verification

- [ ] The repository is the intended `~/.config/nvim` target, with no existing
      configuration overwritten.
- [ ] `nvim --version` reports 0.12 or newer and Neovim starts without startup
      errors.
- [ ] `git`, `curl`, build tools, `rg`, Node, Yarn, Python, Go, Rust, tmux,
      `jq`, and archive tools satisfy the matrix checks.
- [ ] .NET SDK 8 is present and Mason reports all configured LSP packages,
      including `csharp-language-server` version 0.15.0, as installed.
- [ ] A minimal `.csproj` opens with `csharp_ls` attached; other selected
      language integrations have an equivalent smoke check.
- [ ] `:Lazy sync` completes, and the selected Mermaid commands are available.
- [ ] The recorded tmux profile matches the detected host and `~/.tmux.conf`
      resolves to its checked-out path.
- [ ] `tmux show-options -gv prefix` reports `C-a`,
      `tmux show-options -gv status` reports `2`, and
      `tmux show-options -gv pane-border-status` reports `off` after the
      selected config is sourced.
- [ ] TPM plugins install, including public `tmux-agentdock`, and
      `tmux source-file ~/.tmux.conf` succeeds.
- [ ] The loaded profile has AgentDock bindings: `f`, `F`, `J`, and `M` on
      Linux or `C` on WSL.
- [ ] When Pi is selected, `~/.pi/agent/extensions/tmux.ts` resolves to the
      repo's `pi/extensions/tmux.ts`. In a tmux pane, run `/reload` then `/tmux`
      in Pi and confirm the reported session, window and pane match its location.
- [ ] When verifying Pi, use a disposable tmux session and ask Pi to start
      `cat` as `bootstrap-probe`.
      Confirm `tmux_list` shows the service, send a line with `tmux_send` and
      read it back with `tmux_read`. Use `tmux_stop` and `tmux_restart` and
      confirm the service accepts input again in the same pane. Close the test
      session when finished.
- [ ] `~/.pi/agent/extensions/agentdock.ts` exists and `agentdock` is
      executable on the PATH inherited by Pi.
- [ ] When Codex integration is selected, the user's `notify` configuration
      points to `tmux-agentdock/bin/agentdock-codex-notify` and a fixture or
      real completion updates AgentDock state.
- [ ] When Pi recovery is selected, verify `@resurrect-hook-post-save-layout`
      invokes `tmux-resurrect-save` and `@resurrect-processes` includes
      `agentdock-pi->agentdock pi-resume`. Run the plugin's isolated
      `python3 tests/test_pi_resurrect.py` with tmux-resurrect installed.
      Save a fresh layout after registration. Old layouts lack Pi IDs.
- [ ] Legacy Codex recovery is either verified separately or explicitly
      recorded as deferred; it is not required for AgentDock core.
- [ ] The selected copy-mode `y` binding uses OSC 52 without leaving copy mode
      on both Linux and WSL.
- [ ] The selected profile retains the configured Git/status layout, Codex
      bindings, popup shell, and Language Coach bindings. Codex notifications
      and Language Coach credentials remain optional user-owned setup.
- [ ] On a migration, the standard config path, selected profile, Codex notify
      path, and `CODEX_HOME`/`CODEX_SQLITE_HOME` decision are recorded.
- [ ] If old Codex threads are requested, every migrated thread has a database
      record and an existing rollout path; otherwise fresh history is reported.
- [ ] A post-migration resurrect snapshot contains `codex resume <thread_id>`
      for each eligible Codex pane before restore is attempted.
- [ ] Optional Codex and Language Coach steps are either verified or explicitly
      recorded as deferred because they require user credentials or login.

## Output Format

```text
## Host Inventory
- distro:
- architecture:
- tmux profile:
- Neovim:
- configuration target:

## Approved Changes
- system packages:
- links:
- plugin and LSP initialization:
- optional integrations:

## Verification
- Neovim:
- Mason and LSPs:
- tmux and TPM:
- deferred user-owned steps:

## Blockers
- none, or exact next action:
```

## Guardrails

- Never overwrite, delete, or move an existing configuration target without
  explicit user approval.
- Do not use unverified `curl | sh` installers or invent package names,
  versions, or host-specific paths.
- Do not create Git identity, API credentials, Codex authentication, or secret
  files on the user's behalf.
- Do not treat external tools as installed until their executable and the
  dependent Neovim or tmux workflow are both verified.
- Keep machine state outside this repository except for the intended symlinks;
  do not add generated plugin state or host files to Git.
