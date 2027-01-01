# Keep My Ideas

Notices when an AI agent changes your ideas, shows you what changed, and lets you restore yours. Works with Claude Code, Gemini CLI and Codex.

[![Tests](https://github.com/ZStorm-7/keep-my-ideas/actions/workflows/test.yml/badge.svg)](https://github.com/ZStorm-7/keep-my-ideas/actions/workflows/test.yml)

![An AI agent moves "Ads" into the "Will do" list, and Keep My Ideas shows each change](docs/demo.png)

You asked for a small edit. The agent also changed your plan, and you noticed three chats later. Keep My Ideas catches that after every reply, and on every pull request.

## Try it in 10 seconds
Nothing is installed and none of your files are touched.

```bash
curl -fsSL https://raw.githubusercontent.com/ZStorm-7/keep-my-ideas/main/scripts/kmi.py | python3 - demo
```

**Status:** early version 0.11, being tested by its author. Free and open source under the [MIT license](LICENSE).

## Install
One command gives you `kmi` and, if Claude Code is there, the plugin. [Read the script](install.sh) first if you like.

```bash
curl -fsSL https://raw.githubusercontent.com/ZStorm-7/keep-my-ideas/main/install.sh | sh
```


### Claude Code
Needs Claude Code and Python 3 (available as `python3`). Tested on Linux only.

```bash
claude plugin marketplace add ZStorm-7/keep-my-ideas
```

```bash
claude plugin install keep-my-ideas@keep-my-ideas
```

Then start a new Claude Code session.

### Gemini CLI, Codex and other agents
Get a copy that stays in one place, then run `setup` from your project folder:

```bash
git clone https://github.com/ZStorm-7/keep-my-ideas ~/keep-my-ideas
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

**DeepSeek** is a model, not an agent: use it inside Claude Code, Codex or OpenCode and you get that agent's row. DeepSeek itself was not tested. Gemini CLI 0.74.1 and Codex 0.180.0 were tested with a stand-in model, not a live one. `setup` writes this computer's paths into `.gemini/`, `.codex/` and `.agents/`, so don't commit those entries.

### Cursor, Copilot and other agents that read skills
```bash
npx skills add ZStorm-7/keep-my-ideas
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
      - uses: ZStorm-7/keep-my-ideas@main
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
The panel is part of the `keep-my-ideas` skill: running `/keep-my-ideas` opens it, and so does `/ideas-panel`. It also opens when another skill runs; `/ideas-panel auto off` stops that. It leads with your ideas: a small garden with one potted plant for each protected file (a plant turns amber while its file has a change waiting), then what needs review and a growth log of recent changes. In the desktop app the leaves sway and small animations mark each state, unless reduced motion is on. The panel opens in every new session; `/ideas-panel always off` stops that. **Open chats** lists every Claude Code session that is running this plugin: its folder, your latest request, whether it is working, and what last worked and failed. It refreshes every few seconds. Sessions share this through the plugin's own file on your computer, with common kinds of secrets hidden. A session started before this version shows up after it is restarted. Everything else is folded under **Session details**. It shows:
- **Needs you:** changed ideas with **Restore mine** and **Keep new** buttons. Failed tools, agents and replies are listed separately under **Errors**.
- **Goals:** progress through Claude's task list, when it makes one.
- **Agents:** status, task, latest step, token trend, model and tokens. You can rename them.
- **File changes:** lines added and removed per file.
- **Activity:** recent tool calls.
- **Usage:** plan limits (warning at 80%), estimated cost, tokens per model and agent.
- **Before and after:** screenshots of your page around UI changes. Turn it on with `/ideas-shot index.html` or `/ideas-shot http://localhost:3000` (`/ideas-shot off` to stop). Needs Chrome, Chromium or Edge. Pictures stay in `.keep-my-ideas/shots/` and can show anything on the page.
- **Codex:** token counts and limits from the last 7 days, read from Codex's local logs. Not yet tried against a real Codex install.
- **Skill receipt:** files changed, errors, agents and tokens for the latest skill run.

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
