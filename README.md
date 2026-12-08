<img src="docs/icon.svg" width="96" alt="">

# Dial

A per-app sound mixer in GNOME's Quick Settings, like EarTrumpet on Windows.
Press Super+S and click "4 Apps Using Sound" at the bottom, next to GNOME's
"Background Apps": every app playing or recording is there, with the device it
uses. Change its volume, mute it, or send it to
another device. The panel only ever gains that one row.

## What it does

- **Playback:** each app's volume (up to 150 %), mute, and output device.
- **Recording:** the same for apps using a microphone.
- **One row per app**, even when it plays several streams (browser tabs).
- **Shortcuts for the focused app:** Super + Volume Up, Super + Volume Down
  and Super + Mute. Without Super, the volume keys still change the main
  volume. The on-screen display shows the app and its new level.

Click an app's icon to mute it (it fades), drag its slider (or scroll over it)
to change its volume, and click ▾ next to it to pick a device.

## Requirements

- GNOME Shell 50
- PipeWire with its PulseAudio layer (`pipewire-pulse`), or PulseAudio
- `pactl` (package `libpulse` on Arch, `pulseaudio-utils` on Debian and Fedora)

## Install

```sh
git clone https://github.com/breno5g/dial
cd dial
./install.sh
```

It links the extension into `~/.local/share/gnome-shell/extensions/`, so edits
take effect at the next login. Log out and back in afterwards: GNOME on Wayland
only loads extension code at login.

If you use Quick Settings Tweaks, turn its volume mixer off, or every app shows
up twice. `install.sh` prints the command when it's on.

## Change the shortcuts

```sh
dir=~/.local/share/gnome-shell/extensions/dial@breno5g/schemas
GSETTINGS_SCHEMA_DIR=$dir gsettings set org.gnome.shell.extensions.dial app-volume-up "['<Super><Alt>Page_Up']"
```

The keys are `app-volume-up`, `app-volume-down` and `app-volume-mute`.

## Develop

| File in `extension/dial@breno5g/` | What it does |
|---|---|
| `extension.js` | Enables and disables the extension: puts the row in Quick Settings and handles the shortcuts |
| `mixerRow.js` | The "4 Apps Using Sound" row and its submenu: the list, its order, its height, moving an app |
| `appItem.js` | One app in the submenu: icon (mute), name and device, slider, device list |
| `sound.js` | Reads the system's sound streams (GNOME's mixer plus `pactl`) and moves them between devices |
| `apps.js` | Pure logic with no GNOME imports, so it can be tested: parsing `pactl`, grouping streams into apps, finding the app behind a process |

| Command | What it checks |
|---|---|
| `gjs -m tests/apps.test.js` | The logic that groups streams into apps and finds the app behind a process |
| `tests/shots.sh` | Starts a headless GNOME Shell, loads the extension, creates silent fake devices and apps, and saves a screenshot of every state in `tests/shots/`. Removes the fakes when done, even if the shell crashes |

`DESIGN.md` holds the design brief and the decisions behind the layout.

## License

MIT
