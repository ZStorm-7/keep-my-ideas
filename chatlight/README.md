# Chatlight

A strip at the top of your screen that shows what your coding chats are doing: which one needs you, which is stuck, which is working, and how much of your plan limits is used. For Mac and Windows.

**This is a first version.** The data reading is covered by tests. It has been run on a Mac. Notifications, the tray menu and Windows have not been tried.

## Install

See the [main README](../README.md#install): one command installs the app and the panel.

## Run it from source

You need Node.js 20 or newer.

    npm install        # downloads Electron
    npm run demo       # made-up chats, to look around
    npm start          # your own chats
    npm test

The strip stays out of sight. Push the cursor up to the top middle of the screen and it grows out of the notch; it goes when the cursor leaves. Click it to open the panel, with **Garden**, **Sunlight** and **Journal** pages (keys 1, 2, 3; `/` to search). `Ctrl/Cmd + Shift + Space` opens it from anywhere. Escape closes it. Settings are in the tray (menu bar) icon.

`npm run app` builds `dist/mac-arm64/Chatlight.app`, which runs by itself. Without signing, other people will be warned before opening it.

## What it does

- Lists every Claude Code, Codex and Gemini CLI chat from the last day, most urgent first.
- **Harvest XP:** pick a finished chat's flower to earn XP: 10, plus 1 for each step that worked (up to 40), 10 for a clean run and 5 for each day of a streak. Three daily goals add more. Each level costs 4% more than the last, from Seed at level 1 to Old Oak at level 100 (about 120,000 XP), and the Journal ranks your projects for the week. At level 100 your garden can **go to seed**: it starts again at level 1 and earns 10% more for each generation, up to double. It all stays on your computer.
- Has a **side panel** that docks to the right edge of your screen beside any AI tool: one chat in detail, with its steps, files and usage. Turn it on with the side-panel button, the menu bar icon or `Ctrl/Cmd + Alt + Space`; **Hide** folds it to a small tab. It floats over the window beside it rather than pushing it over.
- Says why: a question waiting, a plan waiting for your OK, steps failing, the same step repeating, or a long silence.
- Shows limits, reset times, and "full in about N at this pace".
- Notifies you when a chat needs you, gets stuck or finishes a long task, and when a limit passes 80% or 95%.
- Pin, mute, search, filter, open the project folder, copy the resume command.
- Copy a summary of the day. Quiet for an hour. Hide chat text while you share your screen.

The strip refreshes as soon as a chat log changes, about every second while a chat works, and every 10 seconds when idle.

## The garden

The strip hangs from the top edge and joins the notch. Each active chat is a vine: it grows with every step and browns with every failure. A bud is asking you something, a wilted vine is stuck (click to water it, which copies a nudge to paste), and a flower has finished (click to pick it). Point at a vine to see which chat it is. Themes: light, dark or follow the computer. Click a bud, a card's title or **Go to the chat** to bring that chat's own window forward: the Claude app, VS Code, or the terminal it runs in on a Mac (macOS asks once before the exact tab can be chosen). If no window is found, the resume command is copied instead. While the strip is away, one chat's plant hangs under the notch. Each time the cursor leaves, another chat takes its turn, and a small light beside it glows when one needs you. The **Journal** opens with your week, which you can copy as text, and a notification points to it on Mondays. The bud can be turned off in the tray menu, and the Monday note goes with notifications.

**Sunlight** shows how much of each limit is used: the sun in the panel sinks as you use it. There are ten kinds of plant, and a chat keeps its own. Flowers you pick are planted in today’s meadow and earn XP, shown with your rank in the **Journal**. Every chat has its own note when you brush its vine. Sounds are made by the app, soft and short, and the speaker button turns them off. Fonts are Young Serif and Shantell Sans, under the SIL Open Font License (see `src/ui/fonts`).

## Claude limits

Codex writes its limits to its own logs. Claude Code does not, so the Keep My Ideas plugin in this repository saves them: only percentages and reset times, to `~/.chatlight/claude-limits.json`. They appear after your next reply in a chat.

## Privacy

Everything stays on your computer. The app makes no network requests and never reads sign-in tokens. It reads the chat logs in `~/.claude/projects`, `~/.codex/sessions` and `~/.gemini/tmp`, and the Claude app's record of which chats are archived, and hides common kinds of keys and passwords (not every possible secret).

## What it cannot know

- Chat logs do not record a permission prompt. A step that has been silent for 2 minutes is shown as "May be waiting for permission", and it may just be slow.
- Codex and Gemini CLI support was checked against the log formats of Codex 0.180.0 and Gemini CLI 0.74.1 with sample logs, not yet with a live chat.
- It sees Claude Code, Codex and Gemini CLI chats on this computer, and [any tool that reports its own](OTHER-TOOLS.md), not claude.ai or ChatGPT chats, or cloud sessions.
- The log formats are not a public promise. An update to either tool could break the reading.

## Building it

`npm run dist:mac` and `npm run dist:win` make the installers. A tag such as `v0.13.0` makes GitHub build and release them. They are not signed.
