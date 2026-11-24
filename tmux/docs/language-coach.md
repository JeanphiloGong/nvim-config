# Language Coach

Language Coach is the `<prefix> + e` English rewrite helper inside this tmux
configuration.

It uses an OpenAI-compatible `/chat/completions` API only. It does not call
`codex exec` or `trans`, and missing API configuration is treated as an error
rather than silently falling back.

## Key Bindings

- `<prefix> + e`: open an editable popup with an input section and optional
  context section. Leave the context section empty when it is not needed.
- `<prefix> + H`: open read-only Language Coach history.

The result copied to the clipboard or tmux buffer is the recommended natural
English sentence.

## Configuration

The Language Coach runtime is installed through the separate TPM plugin:

```tmux
set -g @plugin 'JeanphiloGong/tmux-language-coach'
set -g @language_coach_obsidian_vault "$HOME/Documents/Obsidian Vault"
```

The real API config file lives outside both repositories:

```sh
~/.config/tmux-language-rewrite/language.env
```

The plugin repository includes a copyable template:

```sh
$HOME/.tmux/plugins/tmux-language-coach/.env.example
```

Initialize a new machine with:

```sh
mkdir -p ~/.config/tmux-language-rewrite
cp "$HOME/.tmux/plugins/tmux-language-coach/.env.example" ~/.config/tmux-language-rewrite/language.env
chmod 600 ~/.config/tmux-language-rewrite/language.env
```

Fill the required values:

```sh
export TMUX_LANG_API_BASE_URL="https://api.openai.com/v1"
export TMUX_LANG_API_KEY="..."
export TMUX_LANG_API_MODEL="gpt-5.5"
export TMUX_LANG_API_REASONING_EFFORT="low"
export TMUX_LANG_API_TIMEOUT="30"
```

The script fails directly when the config file, `TMUX_LANG_API_BASE_URL`,
`TMUX_LANG_API_KEY`, or `TMUX_LANG_API_MODEL` is missing.

## Output Model

The API response is expected to produce:

- `EN`: a faithful English version of the intended meaning. English drafts are
  minimally corrected; Chinese or mixed input is translated.
- `BEST`: the natural sentence to use for the inferred intent and context.
- `NOTE`: short Chinese explanation of the improvement.
- `TIP`: short grammar or usage tip.
- `CONTEXT`: optional lead-in generated from the editor's context section.

Compatible providers may omit `CONTEXT`; the client treats it as empty. The
other output fields remain required, and malformed responses are reported as
`api_response_invalid`.

When context is supplied, the coach uses it with the original input to infer
what the learner is asking, resolve referents and technical terms, and choose
an appropriate tone. The input remains the primary evidence, and unsupported
details must not be invented. `CONTEXT` is shown before `BEST` in history so
the final wording is easier to interpret.

## History And Status

History is stored locally at:

```sh
~/.tmux-language-history
```

The coach processes `test` as usual and skips the history entry when it is
the entire input after trimming surrounding whitespace.

Failures write a non-sensitive reason to:

```sh
~/.tmux-language.log
```

New log rows contain the request ID, start time, elapsed seconds, and the
specific failure. Input text and API keys are not logged in new rows. The file
is kept at mode `600`.

The tmux status line first shows `Language: translating...` or
`Language: translating with context...`; after the API returns, the shared
message slot updates to `BEST: ...`. If requests overlap, only the newest
request may update status, history, clipboard contents, or paste text. Network
timeouts and other transport errors use the existing retry loop.

The clipboard path is:

1. tmux buffer
2. `@clipboard`
3. `pbcopy`
4. `wl-copy`
5. `xclip`
6. `xsel`
7. `win32yank.exe`
8. `clip.exe`

## English Practice in Obsidian

Both profiles set the vault through `@language_coach_obsidian_vault`. To use
another existing vault on one machine, override it in the local `language.env`.

```sh
export TMUX_LANG_OBSIDIAN_VAULT="$HOME/Documents/Obsidian Vault"
```

After a successful `prefix + e` request, the coach imports missing history
entries into `Knowledge/English/YYYY/YYYY-MM-DD.md` in that vault. Each date
gets one note, and entries from the same day share that note. Try saying each
original sentence in English, then expand its answer in Obsidian for the
natural wording and usage tip. In Neovim, `Space n f` finds the notes by name.

To import existing history immediately or retry a failed export, run the
following command. Repeated imports preserve handwritten text in existing
date notes and use hidden entry markers to skip translations already present.
Keep these markers when editing. The exporter also moves the generated legacy
`English Practice.md` note into date notes when it contains no handwritten text.
The practice notes follow your vault's existing sync settings.

```sh
python3 "$HOME/.tmux/plugins/tmux-language-coach/bin/tmux-language-export.py" "$HOME/Documents/Obsidian Vault"
```

To turn off automatic export on one machine, set `export TMUX_LANG_OBSIDIAN_VAULT=""`
in its `language.env`.

## Related Docs

- tmux entrypoint: [../README.md](../README.md)
- Windows / WSL clipboard: [windows-wsl-clipboard.md](windows-wsl-clipboard.md)
