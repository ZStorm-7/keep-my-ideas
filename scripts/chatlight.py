#!/usr/bin/env python3
"""Tells Chatlight, the strip at the top of the screen, how a chat in any AI tool is doing. Stdlib only."""
import argparse
import json
import os
import re
import sys
from pathlib import Path


def main(argv=None, home=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--id", required=True, help="a name for this chat: letters, digits, - and _")
    p.add_argument("--state", choices=["working", "needs-you", "stuck", "done"])
    p.add_argument("--close", action="store_true", help="the chat is over: take it out of the garden")
    p.add_argument("--cwd", default=os.getcwd())
    for name in ("tool", "title", "why", "asked"):
        p.add_argument("--" + name)
    a = p.parse_args(argv)
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", a.id):
        p.error("--id may hold only letters, digits, - and _")
    if a.close == bool(a.state):
        p.error("give either --state or --close")
    folder = Path(home or Path.home()) / ".chatlight" / "chats"
    file = folder / (a.id + ".json")
    if a.close:
        try:
            file.unlink()
        except FileNotFoundError:
            pass
        return 0
    folder.mkdir(parents=True, exist_ok=True)
    try:
        chat = json.loads(file.read_text(encoding="utf-8"))
        if not isinstance(chat, dict):
            chat = {}
    except (OSError, ValueError):
        chat = {}
    chat.pop("why", None)  # the last reason does not fit the new state
    chat.update({k: v for k, v in vars(a).items() if k in ("state", "cwd", "tool", "title", "why", "asked") and v})
    half = file.with_suffix(".part")
    half.write_text(json.dumps(chat), encoding="utf-8")
    half.replace(file)  # in one step, so that it is never read half written
    return 0


if __name__ == "__main__":
    sys.exit(main())
