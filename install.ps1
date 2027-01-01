# Installs Chatlight on Windows, and the Claude Code plugin if Claude Code is here. Beta: not yet tested by a person.
$ErrorActionPreference = 'Stop'
$from = 'https://github.com/ZStorm-7/sprigwatch/releases/latest/download'
$file = 'Chatlight-windows-setup.exe'
$work = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName())
New-Item -ItemType Directory -Path $work | Out-Null
Write-Host 'Downloading Chatlight...'
Invoke-WebRequest "$from/$file" -OutFile "$work\$file" -UseBasicParsing
Invoke-WebRequest "$from/SHA256SUMS.txt" -OutFile "$work\sums.txt" -UseBasicParsing
$line = Get-Content "$work\sums.txt" | Where-Object { $_ -match [regex]::Escape($file) + '$' } | Select-Object -First 1
if (-not $line) { throw 'The release has no checksum for this file, so it was not installed.' }
if ((Get-FileHash "$work\$file" -Algorithm SHA256).Hash -ne ($line -split '\s+')[0]) { throw 'The download does not match the release, so it was not installed.' }
Start-Process "$work\$file" -Wait
if (Get-Command claude -ErrorAction SilentlyContinue) {
  claude plugin marketplace add ZStorm-7/sprigwatch
  claude plugin install sprigwatch@sprigwatch
  if ($LASTEXITCODE -eq 0) {
    # The plugin was called keep-my-ideas before.
    claude plugin uninstall keep-my-ideas@keep-my-ideas 2>$null
    claude plugin marketplace remove keep-my-ideas 2>$null
  }
  Write-Host 'If that worked, start a new Claude Code chat and its panel opens.'
} else {
  Write-Host 'The claude command was not found, so the panel was not installed. See the README: Only the panel.'
}
Write-Host 'Chatlight is installed. Push the cursor up to the top middle of your screen.'
