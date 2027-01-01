# Add another AI tool

Chatlight reads Claude Code, Codex and Gemini CLI by itself. For Cursor, GitHub Copilot CLI and OpenCode there are ready-made connectors: `python3 scripts/chatlight.py --setup cursor` (or `copilot`, `opencode`). Any other tool can appear in the garden by keeping one small JSON file for each chat in `~/.chatlight/chats/`. Nothing needs to be installed.

```json
{
  "tool": "Cursor",
  "cwd": "/Users/you/projects/shop",
  "title": "Fix the checkout button",
  "state": "needs-you",
  "why": "It asked which address to use"
}
```

- `state` is the only thing required: `working`, `needs-you`, `stuck` or `done`.
- Optional: `asked`, `project`, `worked`, `failed`, `lastError`, `steps` (a list of 1 for worked, 0 for failed), `tokensToday`, `startedAt` (milliseconds).
- Write the file again whenever something changes. Delete it when the chat is closed.
- A chat that has said `working` or `done` for 30 minutes without a change is shown as resting.

If your tool can run a command on an event, the helper in this repository writes the file for you:

```bash
python3 scripts/chatlight.py --id my-chat --tool Cursor --state working --title "Fix the checkout button"
```

```bash
python3 scripts/chatlight.py --id my-chat --close
```
