#!/bin/sh
# Takes a screenshot of every state in tests/shots/, from a headless GNOME Shell
# that doesn't touch the running session. The fake devices and apps play silence
# on silent devices, and are removed even if the shell crashes.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
schemas="$root/extension/corneta@breno5g/schemas"
default_sink=$(pactl get-default-sink)
default_source=$(pactl get-default-source)

cleanup() {
    pkill -f '^pacat .*corneta\.test=1' 2>/dev/null || true
    for id in $(pactl list short modules | grep corneta_test | cut -f1); do
        pactl unload-module "$id" || true
    done
    pactl set-default-sink "$default_sink" || true
    pactl set-default-source "$default_source" || true
}
trap cleanup EXIT INT TERM

glib-compile-schemas "$schemas"
mkdir -p "$root/tests/shots"
rm -f "$root/tests/shots"/*.png
timeout 180 dbus-run-session -- env GSETTINGS_BACKEND=memory CORNETA_ROOT="$root" \
    gnome-shell --headless --no-x11 --virtual-monitor 1366x1100 \
    --automation-script="$root/tests/shots.js" > "$root/tests/shots/shell.log" 2>&1 || true

grep -E 'SHOTS|JS ERROR|Corneta|corneta@' "$root/tests/shots/shell.log" || true
