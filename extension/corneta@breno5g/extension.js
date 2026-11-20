// Corneta: a per-app sound mixer in Quick Settings, and shortcuts for the focused app's volume.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {getMixerControl} from 'resource:///org/gnome/shell/ui/status/volume.js';

import {toGicon} from './appItem.js';
import {stepVolume} from './apps.js';
import {MixerRow} from './mixerRow.js';

const MUTED_ICON = new Gio.ThemedIcon({name: 'audio-volume-muted-symbolic'});
const MEDIA_KEYS = 'org.gnome.settings-daemon.plugins.media-keys';
const KEYS = [['app-volume-up', 1], ['app-volume-down', -1], ['app-volume-mute', 0]];

/** GNOME's own step for the volume keys, as a fraction. */
function volumeStep() {
    const schema = Gio.SettingsSchemaSource.get_default().lookup(MEDIA_KEYS, true);
    return schema ? new Gio.Settings({settings_schema: schema}).get_int('volume-step') / 100 : 0.06;
}

export default class CornetaExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._placeId = 0;
        this._place();
        for (const [key, direction] of KEYS) {
            Main.wm.addKeybinding(key, this._settings, Meta.KeyBindingFlags.NONE,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, () => this._changeFocusedApp(direction));
        }
    }

    disable() {
        for (const [key] of KEYS)
            Main.wm.removeKeybinding(key);
        if (this._placeId)
            GLib.source_remove(this._placeId);
        this._mixer?.destroy();
        this._mixer = null;
        this._settings = null;
    }

    /** Adds the row at the bottom of Quick Settings, right above GNOME's "Background Apps". */
    _place() {
        const quickSettings = Main.panel.statusArea.quickSettings;
        if (!quickSettings._volumeOutput) { // Quick Settings builds its items asynchronously at startup
            this._placeId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
                this._placeId = 0;
                this._place();
                return GLib.SOURCE_REMOVE;
            });
            return;
        }
        this._mixer = new MixerRow(getMixerControl());
        const {menu} = quickSettings;
        menu.addItem(this._mixer, 2);
        // Other extensions add their toggles at the bottom too, sometimes after this one, so the row moves back each
        // time.
        const grid = menu._grid;
        const toBottom = () => {
            const background = quickSettings._backgroundApps?.quickSettingsItems.at(-1);
            if (background)
                grid.set_child_below_sibling(this._mixer, background);
            else
                grid.set_child_above_sibling(this._mixer, null);
        };
        toBottom();
        grid.connectObject('child-added', toBottom, this._mixer);
        menu.connectObject('open-state-changed', (_menu, open) => open && this._mixer.refresh(), this._mixer);
    }

    /** direction: 1 louder, -1 quieter, 0 toggle mute. `app` is only passed by tests/shots.js. */
    _changeFocusedApp(direction, app = Shell.WindowTracker.get_default().focus_app) {
        const items = app && this._mixer ? this._mixer.itemsFor(app) : [];
        if (!items.length) {
            Main.osdWindowManager.showAll(app?.get_icon() ?? toGicon(null), 'Not playing sound', null);
            return;
        }
        const [first] = items;
        let {muted, level} = first;
        if (direction === 0) {
            muted = !muted;
            items.forEach(i => i.setMuted(muted));
        } else {
            level = stepVolume(level, direction * volumeStep(), first.maxLevel);
            muted = level === 0;
            items.forEach(i => i.setLevel(level));
        }
        // The streams report the change a moment later, so show what was asked for.
        Main.osdWindowManager.showAll(muted ? MUTED_ICON : toGicon(first.row.icon), first.row.name,
            muted ? 0 : level, first.maxLevel);
    }
}
