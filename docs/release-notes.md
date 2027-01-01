**Chatlight**, a strip at the top of your screen that shows what your Claude Code, Codex and Gemini CLI chats are doing, and a **panel in every Claude Code chat** that follows that chat.

## Install

Mac, in Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/ZStorm-7/keep-my-ideas/main/install.sh | sh
```

Windows (beta, not yet tested by a person), in PowerShell:

```powershell
irm https://raw.githubusercontent.com/ZStorm-7/keep-my-ideas/main/install.ps1 | iex
```

Or download a file below: `arm64` is for Macs with an Apple chip, `x64` for Intel Macs.

## Good to know

- The first time Chatlight opens, it adds the Keep My Ideas panel to Claude Code, if you have it, and tells you. To remove it: `claude plugin uninstall keep-my-ideas`.
- The app is not signed by Apple or Microsoft. If you download it in a browser, your computer will warn you. On a Mac, try to open it once, then choose **Open Anyway** in System Settings, Privacy & Security. On Windows, choose **More info**, then **Run anyway**.
- It starts when you sign in. The tray (menu bar) icon turns that off.
- It reads your chat logs on your computer and sends nothing anywhere.
