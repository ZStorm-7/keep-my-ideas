#!/bin/sh
# Installs Chatlight (on a Mac), the Claude Code plugin if Claude Code is here, and the `kmi` command.
# Add --no-app to leave Chatlight out. Run it again to update.
set -eu

# The strip at the top of the screen. It is checked against the release's own list before it is opened.
chatlight() {
  case "$(uname -m)" in arm64) arch=arm64 ;; x86_64) arch=x64 ;; *) return 1 ;; esac
  # A shell run under Rosetta says x86_64 on a Mac with an Apple chip.
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] && arch=arm64
  file="Chatlight-mac-$arch.zip"
  from="https://github.com/ZStorm-7/sprigwatch/releases/latest/download"
  work="$(mktemp -d)" || return 1
  echo "Downloading Chatlight (about 110 MB)..."
  curl -fL --progress-bar "$from/$file" -o "$work/$file" && curl -fsSL "$from/SHA256SUMS.txt" -o "$work/sums" || return 1
  want="$(awk -v f="$file" '$2 == f || $2 == "*" f {print $1}' "$work/sums")"
  have="$(shasum -a 256 "$work/$file" | awk '{print $1}')"
  [ -n "$want" ] && [ "$want" = "$have" ] || { echo "The download does not match the release, so it was not installed."; return 1; }
  ditto -xk "$work/$file" "$work/app" || return 1
  [ -d "$work/app/Chatlight.app" ] || return 1
  apps=/Applications
  [ -w "$apps" ] || { apps="$HOME/Applications"; mkdir -p "$apps"; }
  osascript -e 'quit app id "dev.chatlight.app"' >/dev/null 2>&1 || true
  sleep 1
  # The old copy is kept until the new one is in place.
  [ ! -d "$apps/Chatlight.app" ] || mv "$apps/Chatlight.app" "$work/old.app" || return 1
  mv "$work/app/Chatlight.app" "$apps/Chatlight.app" || { [ ! -d "$work/old.app" ] || mv "$work/old.app" "$apps/Chatlight.app"; return 1; }
  open "$apps/Chatlight.app"
  rm -rf "${work:?}"
}

# The panel in Claude uses these two: is Chatlight here, and get only Chatlight.
case "${1:-}" in
  --has-app)
    [ "$(uname -s)" = Darwin ] || exit 3
    [ -d /Applications/Chatlight.app ] || [ -d "$HOME/Applications/Chatlight.app" ]
    exit ;;
  --app-only)
    [ "$(uname -s)" = Darwin ] || exit 3
    if chatlight; then exit 0; else exit 1; fi ;;
esac

app=none
if [ "$(uname -s)" = Darwin ] && [ "${1:-}" != --no-app ]; then
  if chatlight; then app=ok; else app=failed; fi
fi
said() {
  case "$app" in
    ok) echo "Chatlight is running. Push the cursor up to the top middle of your screen." ;;
    failed) echo "Chatlight did NOT install. You can download it from https://github.com/ZStorm-7/sprigwatch/releases" ;;
  esac
}
# Claude Code's own command. People who only use the desktop app often have none on their PATH, so look inside the app.
find_claude() {
  if command -v claude >/dev/null 2>&1; then command -v claude; return; fi
  [ -x "$HOME/.local/bin/claude" ] && { echo "$HOME/.local/bin/claude"; return; }
  support="$HOME/Library/Application Support/Claude"
  for found in "$support"/claude-code-fixed/*/claude.app/Contents/MacOS/claude "$support"/claude-code/*/claude.app/Contents/MacOS/claude "$support"/claude-code/*/claude; do
    [ -f "$found" ] && [ -x "$found" ] && last="$found"
  done
  [ -n "${last:-}" ] && echo "$last"
}

# The plugin first: it needs neither the copy below nor the kmi command.
plugin=none
claude_bin="$(find_claude || true)"
if [ -n "$claude_bin" ]; then
  # "add" fails when the marketplace is already there, so only the install decides. The updates bring an old copy up.
  "$claude_bin" plugin marketplace add ZStorm-7/sprigwatch </dev/null >/dev/null 2>&1 || true
  "$claude_bin" plugin marketplace update sprigwatch </dev/null >/dev/null 2>&1 || true
  if "$claude_bin" plugin install sprigwatch@sprigwatch </dev/null && "$claude_bin" plugin update sprigwatch@sprigwatch </dev/null; then
    plugin=ok
    # The plugin was called keep-my-ideas before. Both at once would check every reply twice.
    "$claude_bin" plugin uninstall keep-my-ideas@keep-my-ideas </dev/null >/dev/null 2>&1 || true
    "$claude_bin" plugin marketplace remove keep-my-ideas </dev/null >/dev/null 2>&1 || true
  else plugin=failed; fi
fi

dir="${KMI_HOME:-$HOME/.keep-my-ideas-app}"
bin="${KMI_BIN:-$HOME/.local/bin}"
# On a Mac without Apple's developer tools, git is only a stub that opens an installer. Do not trigger that.
kmi=ok
if ! command -v python3 >/dev/null || ! command -v git >/dev/null; then kmi=skipped
elif [ "$(uname -s)" = Darwin ] && [ "$(command -v git)" = /usr/bin/git ] && ! xcode-select -p >/dev/null 2>&1; then kmi=skipped
elif [ -d "$dir/.git" ]; then git -C "$dir" pull -q --ff-only || kmi=skipped
else git clone -q --depth 1 https://github.com/ZStorm-7/sprigwatch "$dir" || kmi=skipped
fi

# Chatlight reads Claude Code, Codex and Gemini CLI by itself. These report to it once connected; their own hooks stay.
connected=""
if [ "$kmi" = ok ]; then
  for pair in "cursor:$HOME/.cursor" "copilot:$HOME/.copilot" "opencode:$HOME/.config/opencode"; do
    tool="${pair%%:*}"
    [ -d "${pair#*:}" ] || continue
    python3 "$dir/scripts/chatlight.py" --setup "$tool" >/dev/null 2>&1 && connected="$connected $tool"
  done
fi

if [ "$kmi" = ok ]; then
  mkdir -p "$bin"
  printf '#!/bin/sh\nexec python3 "%s/scripts/kmi.py" "$@"\n' "$dir" > "$bin/kmi"
  chmod +x "$bin/kmi"
fi

echo
said
[ -z "$connected" ] || echo "Connected to Chatlight:$connected (restart them)."
case "$plugin" in
  ok) echo "Installed the Claude Code plugin. Quit Claude, open it again and start a chat: its panel opens." ;;
  failed) echo "The Claude Code plugin did NOT install. See the error above, then run:"
          echo "  claude plugin install sprigwatch@sprigwatch" ;;
  none) echo "Claude Code was not found, so the panel was not installed. Install Claude, then run this command again." ;;
esac
command -v python3 >/dev/null || echo "The panel's idea protection also needs python3: run  xcode-select --install"
if [ "$kmi" = ok ]; then
  echo "Installed the kmi command. Try it:  kmi demo"
  case ":$PATH:" in *":$bin:"*) ;; *) echo "First add $bin to your PATH.";; esac
else
  echo "The optional kmi command was skipped: it needs git and python3."
fi
[ "$plugin" != failed ] && [ "$app" != failed ]
