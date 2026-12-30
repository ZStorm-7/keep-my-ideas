#!/bin/sh
# Installs Keep My Ideas: a `kmi` command, and the Claude Code plugin if Claude Code is here.
set -eu
dir="${KMI_HOME:-$HOME/.keep-my-ideas-app}"
bin="${KMI_BIN:-$HOME/.local/bin}"
command -v git >/dev/null || { echo "git is needed"; exit 1; }
command -v python3 >/dev/null || { echo "python3 is needed"; exit 1; }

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
echo "Installed the kmi command. Try it:  kmi demo"
case "$plugin" in
  ok) echo "Installed the Claude Code plugin. Start a new session to use it." ;;
  failed) echo "The Claude Code plugin did NOT install. See the error above, then run:"
          echo "  claude plugin install keep-my-ideas@keep-my-ideas" ;;
esac
case ":$PATH:" in *":$bin:"*) ;; *) echo "First add $bin to your PATH.";; esac
echo "Then, in your project:  kmi init"
[ "$plugin" != failed ]
