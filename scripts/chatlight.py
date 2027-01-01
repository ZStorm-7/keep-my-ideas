#!/usr/bin/env python3
"""Tells Chatlight, the strip at the top of the screen, how a chat in any AI tool is doing. Stdlib only."""
import argparse
import json
import os
import re
import sys
import time
from pathlib import Path


# ---------- Cursor and GitHub Copilot CLI ----------
# Only events that report what already happened. None of them can block or change what the agent does.
EVENTS = {
    "cursor": {"beforeSubmitPrompt": "prompt", "postToolUse": "worked", "postToolUseFailure": "failed", "stop": "done", "sessionEnd": "close"},
    "copilot": {"userPromptSubmitted": "prompt", "postToolUse": "worked", "postToolUseFailure": "failed", "agentStop": "done", "notification": "waiting", "sessionEnd": "close"},
}
TOOLS = {"cursor": "Cursor", "copilot": "Copilot"}


def load(file):
    try:
        chat = json.loads(file.read_text(encoding="utf-8"))
        return chat if isinstance(chat, dict) else {}
    except (OSError, ValueError):
        return {}


def save(file, chat):
    file.parent.mkdir(parents=True, exist_ok=True)
    half = file.with_suffix(".part")
    half.write_text(json.dumps(chat), encoding="utf-8")
    half.replace(file)  # in one step, so that it is never read half written


def hook(agent, event, given, home):
    """Bring one chat's file up to date with what an agent's hook said."""
    kind = EVENTS[agent][event]
    ident = re.sub(r"[^A-Za-z0-9_-]", "", str(given.get("conversation_id") or given.get("sessionId") or given.get("session_id") or ""))[:60]
    if not ident:
        return
    file = Path(home) / ".chatlight" / "chats" / (agent + "-" + ident + ".json")
    if kind == "close":
        file.unlink(missing_ok=True)
        return
    chat = load(file)
    if kind == "waiting" and given.get("notification_type") not in ("permission_prompt", "elicitation_dialog"):
        return
    roots = given.get("workspace_roots") or [""]
    chat.update(tool=TOOLS[agent], cwd=str(given.get("cwd") or roots[0] or chat.get("cwd", "")))
    short = lambda text, most: " ".join(str(text or "").split())[:most]
    state, why = "working", ""
    if kind == "prompt":
        chat.update(asked=short(given.get("prompt"), 200), startedAt=int(time.time() * 1000), row=0)
        chat.setdefault("title", short(given.get("prompt"), 60))
    elif kind in ("worked", "failed"):
        ok = kind == "worked"
        chat[kind] = int(chat.get(kind, 0)) + 1
        chat["steps"] = (list(chat.get("steps", [])) + [1 if ok else 0])[-24:]
        chat["row"] = 0 if ok else int(chat.get("row", 0)) + 1
        if not ok:
            name = given.get("tool_name") or given.get("toolName") or "A step"
            chat["lastError"] = short("%s: %s" % (name, given.get("error_message") or given.get("error") or "failed"), 70)
        if chat["row"] >= 3:
            state, why = "stuck", "%d steps failed in a row" % chat["row"]
    elif kind == "waiting":
        state, why = "needs-you", short(given.get("message") or "It is waiting for you", 80)
    else:
        state = "done"
        if given.get("status") == "error":
            state, why = "stuck", "The request failed"
    chat.update(state=state, why=why)
    save(file, chat)


def setup(agent, home):
    """Connect one tool for this person. Other hooks they have are left as they are."""
    home = Path(home)
    script = Path(__file__).resolve()
    if agent == "opencode":
        target = home / ".config" / "opencode" / "plugins" / "chatlight.js"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text((script.parent / "connect" / "opencode.js").read_text(encoding="utf-8"), encoding="utf-8")
        return target
    command = lambda event: '"%s" "%s" --hook %s:%s' % (sys.executable if os.name == "nt" else "python3", script, agent, event)
    if agent == "copilot":
        target = Path(os.environ.get("COPILOT_HOME") or home / ".copilot") / "hooks" / "chatlight.json"
        save_json(target, {"version": 1, "hooks": {e: [{"type": "command", "command": command(e), "timeoutSec": 10}] for e in EVENTS[agent]}})
        return target
    target = home / ".cursor" / "hooks.json"
    raw = target.read_text(encoding="utf-8") if target.exists() else ""
    try:
        settings = json.loads(raw) if raw.strip() else {}
        hooks = settings.setdefault("hooks", {})
        for event in EVENTS[agent]:
            others = [h for h in hooks.get(event, []) if "chatlight.py" not in json.dumps(h)]
            hooks[event] = others + [{"command": command(event), "timeout": 10}]
    except (ValueError, AttributeError, TypeError):
        raise ValueError("%s is not a hooks file this can read, so it was left untouched" % target)
    settings.setdefault("version", 1)
    save_json(target, settings)
    return target


def save_json(target, data):
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def main(argv=None, home=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--setup", choices=["cursor", "copilot", "opencode"], help="connect a tool to Chatlight")
    p.add_argument("--hook", help=argparse.SUPPRESS)
    p.add_argument("--id", help="a name for this chat: letters, digits, - and _")
    p.add_argument("--state", choices=["working", "needs-you", "stuck", "done"])
    p.add_argument("--close", action="store_true", help="the chat is over: take it out of the garden")
    p.add_argument("--cwd", default=os.getcwd())
    for name in ("tool", "title", "why", "asked"):
        p.add_argument("--" + name)
    a = p.parse_args(argv)
    home = home or Path.home()
    if a.hook:
        # A hook must never get in the agent's way: it always answers with nothing to do and ends well.
        try:
            agent, event = a.hook.split(":", 1)
            hook(agent, event, json.loads(sys.stdin.read() or "{}"), home)
        except Exception as error:  # noqa: BLE001
            print("chatlight: %s" % error, file=sys.stderr)
        print("{}")
        return 0
    if a.setup:
        try:
            print("Connected: %s\nRestart %s to start reporting." % (setup(a.setup, home), a.setup))
        except (OSError, ValueError) as error:
            print("Error: %s" % error, file=sys.stderr)
            return 1
        return 0
    if not a.id or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", a.id):
        p.error("--id may hold only letters, digits, - and _")
    if a.close == bool(a.state):
        p.error("give either --state or --close")
    folder = Path(home) / ".chatlight" / "chats"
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
