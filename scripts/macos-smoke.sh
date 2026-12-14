#!/usr/bin/env bash
set -euo pipefail

dmg="$(find target/release/bundle/dmg -maxdepth 1 -name '*.dmg' -print -quit)"
if [[ -z "$dmg" ]]; then
  echo "macOS DMG not found" >&2
  exit 1
fi
mountpoint="/tmp/motto-dmg"
app="/tmp/MottoSmoke.app"
rm -rf "$mountpoint" "$app" /tmp/motto-macos-reader.png /tmp/motto-macos-settings.png
mkdir -p "$mountpoint"
hdiutil attach "$dmg" -nobrowse -mountpoint "$mountpoint" >/tmp/motto-dmg-attach.log
cp -R "$mountpoint/Motto.app" "$app"
hdiutil detach "$mountpoint" >/tmp/motto-dmg-detach.log

open -n "$app"
for _ in $(seq 1 90); do
  if pgrep -f "$app/Contents/MacOS/motto-desktop" >/dev/null; then break; fi
  sleep 1
done
if ! pgrep -f "$app/Contents/MacOS/motto-desktop" >/dev/null; then
  echo "Motto did not start" >&2
  exit 1
fi

for _ in $(seq 1 90); do
  if nc -z 127.0.0.1 19050 2>/dev/null; then break; fi
  sleep 1
done
if ! nc -z 127.0.0.1 19050 2>/dev/null; then
  echo "Tor sidecar did not open port 19050" >&2
  exit 1
fi

tor=""
for _ in $(seq 1 60); do
  tor="$(curl -sS --max-time 20 --socks5-hostname 127.0.0.1:19050 https://check.torproject.org/api/ip 2>/dev/null || true)"
  if [[ "$tor" == *'"IsTor":true'* ]]; then break; fi
  sleep 2
done
if [[ "$tor" != *'"IsTor":true'* ]]; then
  echo "Tor verification failed: $tor" >&2
  exit 1
fi
echo "Tor verification: $tor"

osascript -e 'tell application "Motto" to activate' 2>/dev/null || true
sleep 3
screencapture -x /tmp/motto-macos-reader.png
osascript <<'APPLESCRIPT'
tell application "System Events"
  tell process "motto-desktop"
    set frontmost to true
    click button "Settings" of group "Main navigation" of group 1 of UI element 1 of scroll area 1 of group 1 of group 1 of window "Motto"
  end tell
end tell
APPLESCRIPT
sleep 3
screencapture -x /tmp/motto-macos-settings.png
osascript -e 'tell application "System Events" to tell process "motto-desktop" to get entire contents of window 1' >/tmp/motto-macos-ax.txt 2>/tmp/motto-macos-ax.err || true
if ! grep -q 'Tor exit confirmed' /tmp/motto-macos-ax.txt; then
  echo "Settings did not show Tor verification" >&2
  exit 1
fi

app_pid="$(pgrep -f "$app/Contents/MacOS/motto-desktop" | head -1)"
kill -TERM "$app_pid"
sleep 8
if pgrep -f '/MottoSmoke.app/Contents/Resources/resources/tor/tor' >/dev/null; then
  echo "tor survived app exit" >&2
  exit 1
fi
echo "macOS smoke passed"
