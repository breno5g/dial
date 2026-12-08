# DESIGN.md · Dial

> If this file and the code disagree, the code wins until the person decides. Note the conflict under Open questions.

## Product

Dial, part of the Graticule app family, is a GNOME Shell extension that puts a
per-app sound mixer in Quick Settings, like EarTrumpet on Windows. It exists so
changing one app's sound no longer means opening Settings. Main job: press
Super+S, open "apps using sound", and change an app's volume, mute it, or send
it to another device.

Version 1:

- Playback: volume, mute and output device for each app.
- Recording: volume, mute and input device for each app using the microphone.
- One row per app: an app's streams (several Firefox tabs) share one slider.
- Keyboard shortcuts: raise, lower and mute the focused app.
- Volume above 100 % for each app.

## Audience and voice

- The author first, on their laptop (GNOME 50, Wayland, PipeWire). Public
  repository (assumed, like TabScreen).
- Interface text in English: short labels, sentence case (carried over from
  TabScreen).
- The current value is visible without opening anything: a percentage next to
  each slider.

## Mood

Words: native (carried over from TabScreen). It should look like part of
GNOME's own sound sliders. Never like: anything that gives away it's an
extension; a separate mixer window like pavucontrol (assumed).

## Brand

None of its own. Design system source: GNOME Shell's stock widgets, the same
ones as the sound sliders: `QuickSlider` for each app,
`PopupMenuItem` with a check ornament for device lists, section headers like
the Shell's own, and the Shell theme. App icons come from the stream; other
icons from the symbolic icon theme. A small stylesheet holds sizes and spacing
only, never colours, so light and dark keep working (see the Decisions log).

## References

- **EarTrumpet flyout (Windows)**: take the percentage next to each slider,
  apps grouped under the device they play on, scrolling on a slider to change
  that app's volume, and an icon and name on every row. Avoid: nothing noted
  (assumed).
- **GNOME Quick Settings › sound output slider**: take the slider's look and
  the device list with a check on the current one. Avoid: nothing noted
  (assumed).
- **Quick Settings Tweaks › volume mixer** (installed, tried on 2026-11-20):
  take the sliders in the panel and muting by clicking the icon. Avoid: it only
  changes volume; there's no choice of device and no microphone.

## Constraints

- GNOME Shell 50 on Wayland: extension code only reloads at login.
- PipeWire with its PulseAudio layer. The Shell's mixer library (Gvc) changes
  volume and mute but can't tell which device or process a stream has, nor move
  it, so `pactl` does that.
- Quick Settings Tweaks stays installed. Its volume mixer must be off, or every
  app shows up twice.
- Quick Settings doesn't scroll, so the app list does, past half the screen.
- Light and dark follow the Shell theme. Motion: the Shell's defaults only.

## Decisions log

- 2026-11-20 — (Replaced the same day, see below.) The app list is fixed in the
  Quick Settings panel, below the main volume sliders — closest to EarTrumpet: Super+S shows everything with no
  extra click.
- 2026-11-20 — Apps are grouped under the device they play on, one section per
  device; the [>] on each row picks another device — taken from EarTrumpet.
- 2026-11-20 — Version 1 includes recording per app, one row per app, shortcuts
  for the focused app and volume above 100 % — the author picked all four.
- 2026-11-20 — Name: Corneta, UUID `corneta@breno5g` — the author picked it.
- 2026-11-20 — Visual rules carried over from TabScreen: native look, stock
  widgets, English interface text, GNOME 50 only.
- 2026-11-20 — No design tool: GNOME Shell's widgets are the design system, so
  there's nothing to import or draw outside the Shell. Boards are screenshots
  of the real extension in a headless Shell (`tests/shots.sh`).
- 2026-11-20 — Approved states: apps with paused sound still show; recording is
  grouped by input device like playback; the section hides when no app uses
  sound; a device title shows even with one device.
- 2026-11-20 — Shortcuts: Super + Volume Up / Down / Mute, changed through
  `gsettings`, no preferences window — Super+Alt+↑/↓ belong to GNOME; the
  author picked the volume keys.
- 2026-11-20 — Volume goes up to 150 % for every app, whatever GNOME's
  Over-Amplification setting says — the author asked for it; it's off here.
- 2026-11-20 — Muted: the app's icon becomes the mute icon and the slider and
  percentage show 0, like GNOME's own slider; the name stays.
- 2026-11-20 — Row icons follow the Shell's symbolic style; apps without a
  symbolic icon show a music note, and the name above tells them apart.
- 2026-11-20 — (Replaced the same day, see below.) The device menu opens below the whole section, not below the
  row — Quick Settings places a menu under the item that owns it, and the rows
  live inside a scroll view. The menu's header names the app.
- 2026-11-20 — "Playback" and "Recording" titles appear only when both lists
  show — "Playback" alone says nothing.
- 2026-11-20 — A small stylesheet (sizes and spacing only): a fixed width for
  the percentage so sliders line up, wider gaps before titles than between apps
  — found in the self-check; "no custom CSS" couldn't line the sliders up.
- 2026-11-20 — (Now half the screen, in the submenu.) The list grows up to 45 % of the screen, then scrolls with
  GNOME's edge fade.
- 2026-11-20 — Long app names end in "…"; the mixer never widens the panel —
  found in the self-check with a 90-character name.
- 2026-11-20 — A failed move is a GNOME notification that says what to do:
  "Couldn't move Spotify to LG TV — LG TV was disconnected. Pick another
  device."
- 2026-11-20 — (Row reshaped below.) The mixer moved into a submenu behind one row, "4 apps using
  sound · Spotify, Firefox…", built like GNOME's own Background Apps row — with
  the list in the panel, every app opened made Quick Settings taller (the
  author's request). The subtitle lists the apps in the submenu's order.
- 2026-11-20 — (Replaced by option A below.) In the submenu, an app's devices expand right below it, one app
  at a time — a menu can't open over a menu. Picking a device closes the list.
- 2026-11-20 — When the last app quits with the submenu open, the row stays
  ("No apps using sound") until the submenu closes — hiding it under an open
  menu misplaces the menu, as GNOME notes for Background Apps.
- 2026-11-20 — (Replaced by option A below.) The row sits right below the main volume slider, above the
  microphone's — the author's request. It is a plain Quick Settings item, not a
  QuickToggle: it has no on/off state, and Quick Settings Tweaks' toggle
  ordering moved every QuickToggle, this row included, in among the toggles.
- 2026-11-20 — (Replaced by option A below.) The row is shaped like the sliders around it: a ♫ icon
  (`audio-x-generic-symbolic`) in their icon column, one regular-weight line
  with the app names where their track starts, the arrow in their arrow
  column; the count ("4 apps using sound") moved to the submenu header — with
  a bold two-line title and no icon it read as loose text dropped in the panel
  (the author's feedback). One CSS rule lines it up (6px in, 18px spacing).
- 2026-11-20 — Option A of three prototypes (A: Background Apps items with a
  slider; B: only move the row; C: compact list, controls on click), picked by
  the author: the row sits at the bottom, right above GNOME's "Background Apps"
  and built exactly like it ("4 Apps Using Sound", bold, arrow at the end);
  each app in the submenu is a Background Apps item: its colour icon (click to
  mute, faded when muted), "Name · device", the slider and percentage below,
  and ▾ to open its devices right under it. Device titles are gone; apps on the
  same device stay together. A "Recording" separator splits the microphone
  apps — the author asked for "something like Background Apps down there".
- 2026-11-20 — Title Case for the row and the submenu header ("4 Apps Using
  Sound"), like GNOME's "1 Background App" next to it — the author's choice;
  the rest of the text stays in sentence case.
- 2026-11-20 — The list grows into the room left on screen below the row, then
  scrolls — at the bottom of the panel, "half the screen" ran off the screen.
- 2026-11-20 — Flatpak apps are found through PipeWire's client tag
  (`pipewire.access.portal.app_id`), since their PID is the sandbox's — Discord
  showed up as "discord".
- 2026-12-08 — Renamed Corneta → Dial, as part of the Graticule app family (see
  ~/Development/projects/design-system/DESIGN.md). UUID dial@breno5g, schema
  org.gnome.shell.extensions.dial.

## Open questions

- Publish on extensions.gnome.org? Unlike TabScreen, it needs nothing built
  separately.
- Does WirePlumber bring an app back to the device it was moved to after a
  restart? Not checked yet.
