# Sprigwatch

**[sprigwatch.deployxa.online](https://sprigwatch.deployxa.online)**: see it working and get the install command.

A garden for your AI chats. Its **Keep My Ideas** feature keeps your ideas as you wrote them. Two things work together:

- **Chatlight** is a strip at the top of your screen. It shows what your Claude Code, Codex and Gemini CLI chats are doing, in Claude or out of it: who needs you, who is stuck, and how much of your limits is used. [Any other AI tool](chatlight/OTHER-TOOLS.md) can join in.
- **The panel** sits inside each Claude Code chat and follows only that chat: what you asked, what it is doing now, its plan, the files it changed, what went wrong. It also notices when the agent changes your ideas, and lets you restore yours.

[![Tests](https://github.com/ZStorm-7/sprigwatch/actions/workflows/test.yml/badge.svg)](https://github.com/ZStorm-7/sprigwatch/actions/workflows/test.yml)

| Chatlight, at the top of the screen | The panel, inside a chat |
|---|---|
| ![Chatlight opened: a landscape and the chats that need attention](docs/chatlight.png) | ![The panel in full screen: this chat's requests, plan, files and memory](docs/panel.png) |

Both pictures use made-up chats. The panel's letters are Young Serif and Shantell Sans, two open fonts ([licences](docs/FONTS.md)); nothing has to be installed.

## Try it in 10 seconds
Nothing is installed and none of your files are touched.

```bash
curl -fsSL https://raw.githubusercontent.com/ZStorm-7/sprigwatch/main/scripts/kmi.py | python3 - demo
```

**Status:** early version 0.13, being tested by its author. Free and open source under the [MIT license](LICENSE).

## Install
**Mac.** One command in Terminal gives you Chatlight, the panel (if Claude or Claude Code is installed) and the `kmi` command. Run it again to update. Already chatting with Claude Code? You can also paste the command into a chat and ask it to run it. [Read the script](install.sh) first if you like.

```bash
curl -fsSL https://raw.githubusercontent.com/ZStorm-7/sprigwatch/main/install.sh | sh
```

**Windows (beta).** In PowerShell. Built automatically, but not yet tested by a person: please [say what breaks](https://github.com/ZStorm-7/sprigwatch/issues).

```powershell
irm https://raw.githubusercontent.com/ZStorm-7/sprigwatch/main/install.ps1 | iex
```

Either one brings the other: the first time Chatlight opens it adds the panel to Claude Code (and says so), and the panel has a button for Chatlight. Chatlight opens by itself, then again whenever you sign in; its menu bar icon turns that off. **You do not need Claude open.** Push the cursor up to the top middle of the screen to bring it down. [More about Chatlight](chatlight/README.md).

You can also [download it](https://github.com/ZStorm-7/sprigwatch/releases/latest). The app is not signed by Apple or Microsoft, so a browser download gets a warning: on a Mac try to open it once, then choose **Open Anyway** in System Settings, Privacy & Security; on Windows choose **More info**, then **Run anyway**.

### Only the panel, in Claude Code
Needs Claude Code and Python 3 (available as `python3`). Tested on Linux and macOS.

```bash
claude plugin marketplace add ZStorm-7/sprigwatch
```

```bash
claude plugin install sprigwatch@sprigwatch
```

Then start a new Claude Code session. On a Mac its panel then offers **Get the top bar**, which installs Chatlight in one press.

### Gemini CLI, Codex and other agents
Get a copy that stays in one place, then run `setup` from your project folder:

```bash
git clone https://github.com/ZStorm-7/sprigwatch ~/keep-my-ideas
```

```bash
python3 ~/keep-my-ideas/scripts/kmi.py protect ideas.md
```

```bash
python3 ~/keep-my-ideas/scripts/kmi.py setup gemini
```

Use `setup codex` for Codex, then type `/hooks` inside Codex and trust the three hooks; they are skipped until you do. `setup git` adds a commit check that works with any agent or editor, and `kmi.py check` runs it by hand. The commit check also stops on edits you made yourself until you accept them with `kmi.py keep all`.

| Agent | Checked after replies | Agent answering for you | Panel |
|---|---|---|---|
| Claude Code | Yes | You are asked to confirm | Yes |
| Gemini CLI | Yes | Refused; you run the command | No |
| Codex | Yes | Refused; you run the command | No |
| Anything else | Run `check`, or commit | Not guarded | No |

The **Panel** column is the panel inside the app, which only Claude Code allows. For every other tool, Chatlight has a side panel of its own, docked at the right edge of your screen, with the same **Your ideas** card: **Restore mine** and **Keep new** (it needs Python 3). The one-line installer also connects Cursor, Copilot and OpenCode if it finds them.

### Connect Cursor, Copilot or OpenCode to Chatlight
With the copy in `~/keep-my-ideas`, run the one you use, then restart that tool:

```bash
python3 ~/keep-my-ideas/scripts/chatlight.py --setup cursor
```

```bash
python3 ~/keep-my-ideas/scripts/chatlight.py --setup copilot
```

```bash
python3 ~/keep-my-ideas/scripts/chatlight.py --setup opencode
```

These were written from each tool's documentation or released source and tested with sample events, not yet against the live tools. They only listen: none can block or change what the agent does.

**DeepSeek** is a model, not an agent: use it inside Claude Code, Codex or OpenCode and you get that agent's row. DeepSeek itself was not tested. Gemini CLI 0.74.1 and Codex 0.180.0 were tested with a stand-in model, not a live one. `setup` writes this computer's paths into `.gemini/`, `.codex/` and `.agents/`, so don't commit those entries.

### Cursor, Copilot and other agents that read skills
```bash
npx skills add ZStorm-7/sprigwatch
```

This copies the skill and its checker into your project. Ask your agent to "protect ideas.md". Installed this way, nothing is checked automatically and the agent is not stopped from answering for you; use the plugin, `setup` or `setup git` for that.

## Check pull requests
Flags changed, moved or deleted ideas in `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `PLAN.md` and `ideas.md`, whichever agent or person made them. Save as `.github/workflows/keep-my-ideas.yml`:

```yaml
name: Keep My Ideas
on: pull_request
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: ZStorm-7/sprigwatch@main
        # with:
        #   files: docs/spec.md CLAUDE.md
        #   fail: "false"   # warn only
```

For safety, replace `@main` with a commit ID, so a later change here cannot alter your checks. Locally: `kmi diff --base origin/main`.

## Use
The side panel updates itself about every 2 seconds, and checks your ideas about every 10 seconds, also while Claude is still working.

In a terminal, `kmi init` finds your rules and plan files, asks which to protect and sets up the agents it finds.

1. Say: `protect my ideas in ideas.md`
2. Work as usual. After every reply the files are checked. If nothing changed, you hear nothing.
3. If an idea was edited, deleted or moved under another heading without you asking, you see before and after. Answer "keep it" or "restore mine". Claude Code asks you to confirm before the agent can apply either.

Each heading or bullet, sub-bullets included, counts as one idea. Plain paragraphs separated by blank lines count too, except directly under a heading, where they belong to the heading's idea. Changes to bullet style, list numbers and line wrapping are ignored. New lines are listed as a note. A change you made between replies is noted, not questioned. A deleted or renamed file counts as one change. You are reminded once about an unanswered change. `restore all` and `keep all` answer everything at once. Files worth protecting: `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `PLAN.md`.

## Lock a single idea
Put `<!-- keep -->` at the end of an idea, then run `kmi protect --only-marked PLAN.md` (or ask your agent to). Only marked ideas are watched; a marked heading or bullet covers everything under it. Removing a marker counts as a change. In the pull request check, use `only-marked: "true"`.

## History and preview
`kmi history` lists when ideas changed and what you kept or restored. `kmi restore --dry-run <id>` shows what a restore would change. In the panel, **Restore mine** shows that preview first.

## The panel
Every Claude Code chat has its own panel, about that chat and nothing else. Open another chat and you see that one's. It opens in new chats by itself (`/ideas-panel always off` stops that), and a chat you come back to is read back from the start. It shows:
- **Right now:** the request it is on, the current step, how its recent steps went, and how much it looked at, edited and ran.
- **Its plan:** Claude's task list, when it makes one.
- **What went wrong**, and **what you asked:** every request, how long it took and the files it changed.
- **Files it changed:** lines added and removed.
- **Memory and limits:** how full this chat's memory is, plan limits used (warning at 80%), tokens and estimated cost.
- **Your ideas:** the files you protect as potted plants. A changed idea moves to the top, with **Restore mine** and **Keep new**.
- **Your other chats**, briefly, and under **More** every step, tokens by model and skills.

**Size.** Buttons at its top make it fill the window, sit beside the chat, or leave the screen. The app keeps its side column open after **Hide**. Press **Cmd + \\** to close it, or use the **✕** on the panel's tab to close both at once. On a Mac, Chatlight can press it for you: tick **Close Claude’s empty column after Hide** in its menu bar icon and allow it under Accessibility. If another tab is open in that column, the shortcut closes that one. Hidden, it stays hidden in that chat, and an **Open panel** bar above the message box brings it back in one press (so does `/ideas-panel`). **Leafy window** (or `/ideas-panel leaves`) gives the whole Claude app a garden look: soft green colours, and vines down the two edges that stay clear of the words. It follows you into every chat until you clear the leaves. It takes the place of any other look a plugin has set.

- **Before and after:** screenshots of your page around UI changes. Turn it on with `/ideas-shot index.html` or `/ideas-shot http://localhost:3000` (`/ideas-shot off` to stop). Needs Chrome, Chromium or Edge. Pictures stay in `.keep-my-ideas/shots/` and can show anything on the page.
- **Codex:** token counts and limits from the last 7 days, read from Codex's local logs. Not yet tried against a real Codex install.

The panel needs a Claude Code version that supports mods (tests pass on 2.1.332 and 2.1.358; seen on screen only on 2.1.358). Mods can also be switched off for your account; the idea check still works then. The panel hides common kinds of keys and passwords, but not every possible secret. It has been checked on screen in a terminal, not yet in the desktop app.

## Limits
- Saved copies stay in your project folder. When an idea changes, the before and after text is given to your AI agent to explain, so it goes wherever your agent sends text.
- It watches only files you protect, not chat memory.
- New lines are listed but not judged: it cannot tell whether one contradicts an idea.
- Reordering ideas under the same heading is not reported, even in a numbered list where the order may matter.
- The agent writes the plain-English explanation and decides whether you clearly asked for a change. It can get that wrong.
- It is not a lock. The guard catches the usual commands and edits, including deleting `.keep-my-ideas/`, but an agent determined to get around it could. Keep your own backups too. The prompt was seen in a terminal in manual, accept edits, auto, don't ask and bypass permissions modes (Claude Code 2.1.358).
- Changes made when a reply is interrupted are caught after the next reply.

[PANEL.md](PANEL.md) has the panel plan, [PLAN.md](PLAN.md) the version 1 decisions and [RESEARCH.md](RESEARCH.md) the background.

## Help out
Report a missed change, or pick something from the [ideas list](docs/ROADMAP.md). See [CONTRIBUTING.md](CONTRIBUTING.md). If this saved one of your ideas, a star helps others find it.
