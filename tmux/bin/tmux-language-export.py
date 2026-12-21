"""Import Language Coach history into date-based Obsidian practice notes."""

import argparse
from collections import defaultdict
from datetime import datetime
import fcntl
import hashlib
import html
import os
from pathlib import Path
import re
import sys
import tempfile


ROOT = Path("Knowledge/English")
LEGACY_NOTE = ROOT / "English Practice.md"
OWNER = "<!-- tmux-language-practice -->"
ENTRY = re.compile(r"^<!-- coach-entry ([0-9a-f]{64}) -->$", re.M)
ENTRY_BLOCK = re.compile(
    r"^<!-- coach-entry ([0-9a-f]{64}) -->\n.*?(?=^<!-- coach-entry |\Z)",
    re.M | re.S,
)


def markdown(text):
    # Keep snippets, wiki links and embedded images literal in Obsidian.
    return re.sub(r"([\\`*_~\[\]|$])", r"\\\1", html.escape(text, quote=False))


def read_history(path):
    for number, line in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
        if not line.strip():
            continue
        fields = line.rstrip("\r").split("\t")
        key = line  # Older formats had no request ID.
        if len(fields) in (8, 9):
            timestamp, key, _, original, english, best, note, tip = fields[:8]
        elif len(fields) == 7:
            timestamp, _, original, english, best, note, tip = fields
        elif len(fields) == 3:
            timestamp, original, best = fields
            english = note = tip = ""
        else:
            raise ValueError(f"unrecognized history format on line {number}")
        try:
            when = datetime.fromisoformat(timestamp.replace("Z", "+00:00")).astimezone()
        except ValueError:
            raise ValueError(f"invalid history date on line {number}") from None
        identifier = hashlib.sha256(key.encode()).hexdigest()
        details = [("Natural English", best or english)]
        if english and best and english != best:
            details.append(("Direct English", english))
        details.extend([("Coach's note", note), ("Usage tip", tip)])
        if len(fields) == 9:
            details.append(("Context", fields[8]))
        block = [
            f"<!-- coach-entry {identifier} -->",
            f"**My sentence** {markdown(original)}",
            "",
            "> [!example]- Show the English and usage tip",
        ]
        block.extend(
            f"> - **{label}** {markdown(value)}"
            for label, value in details
            if value
        )
        yield identifier, when, "\n".join(block)


def note_text(day, now, blocks):
    return (
        f'---\ncreated: "{now}"\nupdated: "{now}"\n---\n\n'
        f"# English Practice - {day}\n\n"
        f"{OWNER}\n"
        "Try saying the original sentence before opening the answer.\n\n"
        + "\n\n".join(blocks)
        + "\n"
    )


def update_properties(text, now):
    header = re.match(r"\A---\n(.*?)^---$", text, re.M | re.S)
    if not header:
        if text.startswith("---"):
            raise ValueError("check the note's frontmatter before importing")
        return f'---\nupdated: "{now}"\n---\n\n' + text

    props = header[1]
    props, count = re.subn(r"^updated:.*$", f'updated: "{now}"', props, flags=re.M)
    if count > 1:
        raise ValueError("the note has duplicate updated properties")
    if not count:
        props += f'updated: "{now}"\n'
    return text[:header.start(1)] + props + text[header.end(1):]


def update_day_note(target, day, entries):
    old = target.read_bytes() if target.exists() else None
    if target.is_symlink():
        raise ValueError(f"the target path is a symlink: {target}")
    text = old.decode("utf-8") if old is not None else ""
    if old is not None and OWNER not in text.splitlines():
        raise ValueError(f"the target already contains another note: {target}")

    seen = set(ENTRY.findall(text))
    pending = [
        (when, block)
        for identifier, when, block in entries
        if identifier not in seen
    ]
    if not pending:
        return 0

    now = datetime.now().astimezone().isoformat(timespec="seconds")
    blocks = [block for _, block in sorted(pending, key=lambda item: item[0])]
    if old is None:
        text = note_text(day, now, blocks)
    else:
        text = update_properties(text, now).rstrip() + "\n\n" + "\n\n".join(blocks) + "\n"

    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as handle:
        temporary = Path(handle.name)
    try:
        temporary.write_text(text, encoding="utf-8")
        if old is None:
            os.link(temporary, target)  # An editor may also have created the note.
        else:
            if target.read_bytes() != old:
                raise ValueError(f"the note changed during import, retry: {target}")
            os.replace(temporary, target)
    finally:
        if temporary.exists():
            temporary.unlink()
    return len(pending)


def legacy_is_generated(legacy, history_ids):
    if not legacy.exists() or legacy.is_symlink():
        return False
    text = legacy.read_text(encoding="utf-8")
    markers = set(ENTRY.findall(text))
    if OWNER not in text.splitlines() or markers != history_ids:
        return False

    remaining = ENTRY_BLOCK.sub("", text)
    remaining = re.sub(r"\A---\n.*?^---\n?", "", remaining, flags=re.M | re.S)
    remaining = re.sub(r"^# English Practice\s*$", "", remaining, flags=re.M)
    remaining = re.sub(rf"^{re.escape(OWNER)}\s*$", "", remaining, flags=re.M)
    remaining = re.sub(r"^Read your sentence and try saying it in English before opening the answer\.\s*$", "", remaining, flags=re.M)
    remaining = re.sub(r"^## \d{4}-\d{2}-\d{2}\s*$", "", remaining, flags=re.M)
    return not remaining.strip()


def export(vault, history):
    vault = vault.expanduser().resolve(strict=True)
    root = vault / ROOT
    root.mkdir(parents=True, exist_ok=True)
    if root.is_symlink():
        raise ValueError(f"the English notes directory is a symlink: {root}")

    groups = defaultdict(list)
    history_ids = set()
    for identifier, when, block in read_history(history.expanduser()):
        groups[when.date().isoformat()].append((identifier, when, block))
        history_ids.add(identifier)

    directory = os.open(root, os.O_RDONLY)
    try:
        fcntl.flock(directory, fcntl.LOCK_EX)
        added = 0
        for day, entries in sorted(groups.items()):
            year_dir = root / day[:4]
            year_dir.mkdir(exist_ok=True)
            target = year_dir / f"{day}.md"
            added += update_day_note(target, day, entries)

        legacy = root / LEGACY_NOTE.name
        if legacy_is_generated(legacy, history_ids):
            legacy.unlink()
    finally:
        os.close(directory)
    return added


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vault", type=Path)
    parser.add_argument("--history", type=Path, default=Path.home() / ".tmux-language-history")
    args = parser.parse_args()
    try:
        count = export(args.vault, args.history)
    except (OSError, ValueError) as exc:
        sys.exit(f"English Practice import failed: {exc}")
    print(f"Added {count} practice entries.")
