#!/bin/sh
# Installs Chatlight (on a Mac), the `kmi` command, and the Claude Code plugin if Claude Code is here.
# Add --no-app to leave Chatlight out. Run it again to update.
set -eu

# The strip at the top of the screen. It is checked against the release's own list before it is opened.
chatlight() {
  case "$(uname -m)" in arm64) arch=arm64 ;; x86_64) arch=x64 ;; *) return 1 ;; esac
  # A shell run under Rosetta says x86_64 on a Mac with an Apple chip.
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] && arch=arm64
  file="Chatlight-mac-$arch.zip"
  from="https://github.com/ZStorm-7/keep-my-ideas/releases/latest/download"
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

app=none
if [ "$(uname -s)" = Darwin ] && [ "${1:-}" != --no-app ]; then
  if chatlight; then app=ok; else app=failed; fi
fi
said() {
  case "$app" in
    ok) echo "Chatlight is running. Push the cursor up to the top middle of your screen." ;;
    failed) echo "Chatlight did NOT install. You can download it from https://github.com/ZStorm-7/keep-my-ideas/releases" ;;
  esac
}
dir="${KMI_HOME:-$HOME/.keep-my-ideas-app}"
bin="${KMI_BIN:-$HOME/.local/bin}"
command -v git >/dev/null || { said; echo "git is needed for the rest"; exit 1; }
command -v python3 >/dev/null || { said; echo "python3 is needed for the rest"; exit 1; }

if [ -d "$dir/.git" ]; then
  git -C "$dir" pull -q --ff-only
else
  git clone -q --depth 1 https://github.com/ZStorm-7/keep-my-ideas "$dir"
fi

mkdir -p "$bin"
printf '#!/bin/sh\nexec python3 "%s/scripts/kmi.py" "$@"\n' "$dir" > "$bin/kmi"
chmod +x "$bin/kmi"

plugin=none
if command -v claude >/dev/null; then
  # "add" fails when the marketplace is already there, so only the install decides.
  claude plugin marketplace add ZStorm-7/keep-my-ideas </dev/null || true
  if claude plugin install keep-my-ideas@keep-my-ideas </dev/null; then plugin=ok; else plugin=failed; fi
fi

echo
said
echo "Installed the kmi command. Try it:  kmi demo"
case "$plugin" in
  ok) echo "Installed the Claude Code plugin. Start a new chat and its panel opens." ;;
  failed) echo "The Claude Code plugin did NOT install. See the error above, then run:"
          echo "  claude plugin install keep-my-ideas@keep-my-ideas" ;;
esac
case ":$PATH:" in *":$bin:"*) ;; *) echo "First add $bin to your PATH.";; esac
echo "Then, in your project:  kmi init"
[ "$plugin" != failed ]
