#!/bin/sh
# Link the extension from this repo into place, so edits here take effect
# without copying. Safe to run again.
set -eu
repo=$(cd "$(dirname "$0")" && pwd)
ext=corneta@breno5g
ext_dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"

if ! command -v pactl >/dev/null; then
    echo "pactl not found: install libpulse (Arch) or pulseaudio-utils (Debian, Fedora)" >&2
    exit 1
fi

target="$ext_dir/$ext"
if [ -e "$target" ] && [ ! -L "$target" ]; then
    echo "$target exists and isn't a symlink; move it away first" >&2
    exit 1
fi
mkdir -p "$ext_dir"
glib-compile-schemas "$repo/extension/$ext/schemas"
ln -sfn "$repo/extension/$ext" "$target"
echo "$target -> $repo/extension/$ext"
gnome-extensions enable "$ext" 2>/dev/null || true

# Quick Settings Tweaks has its own app mixer; with both on, every app shows up twice.
qst="$ext_dir/quick-settings-tweaks@qwreey/schemas"
if [ -d "$qst" ] && [ "$(GSETTINGS_SCHEMA_DIR=$qst gsettings get org.gnome.shell.extensions.quick-settings-tweaks volume-mixer-enabled 2>/dev/null)" = true ]; then
    echo "Quick Settings Tweaks' volume mixer is on, so apps would show up twice. Turn it off with:"
    echo "  GSETTINGS_SCHEMA_DIR=$qst gsettings set org.gnome.shell.extensions.quick-settings-tweaks volume-mixer-enabled false"
fi
echo "Log out and back in to load extension changes (GNOME on Wayland can't reload them)."
