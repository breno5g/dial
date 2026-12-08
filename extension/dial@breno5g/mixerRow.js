// The "4 Apps Using Sound" row in Quick Settings and the submenu that holds the mixer.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import {QuickSettingsItem} from 'resource:///org/gnome/shell/ui/quickSettings.js';

import {AppItem} from './appItem.js';
import {Owl} from './owl.js';
import {KINDS, isCancelled, loadRows, moveRow} from './sound.js';

const REFRESH_DELAY_MS = 150;
const SCREEN_MARGIN = 48; // Quick Settings' own padding and shadow below the menu
const MIN_LIST_HEIGHT = 140; // about two apps, even on a short screen
const APPS_ICON = 'audio-x-generic-symbolic';

/**
 * Built like GNOME's "Background Apps" row right below it, and like it the panel never grows past that one line. It
 * isn't a QuickToggle: it has no on/off state, and extensions that reorder toggles (Quick Settings Tweaks) would move
 * it.
 */
export const MixerRow = GObject.registerClass(
class MixerRow extends QuickSettingsItem {
    _init(control) {
        super._init({hasMenu: true, visible: false, can_focus: true, style_class: 'quick-toggle background-apps-quick-toggle'});
        this._control = control;
        this._items = new Map(); // row key → AppItem
        this._headers = [];
        this._shape = '';
        this._count = 0;
        this._refreshId = 0;
        this._generation = 0;
        this._warned = false;
        this._cancellable = new Gio.Cancellable();

        this._buildRow();
        this._buildMenu();

        const refresh = () => this.refresh();
        control.connectObject(
            'state-changed', refresh,
            'stream-added', refresh, 'stream-removed', refresh, 'stream-changed', refresh,
            'output-added', refresh, 'output-removed', refresh, 'input-added', refresh, 'input-removed', refresh,
            'default-sink-changed', refresh, 'default-source-changed', refresh, this);
        this.connect('destroy', () => {
            this._cancellable.cancel();
            if (this._refreshId)
                GLib.source_remove(this._refreshId);
            this.menu.destroy(); // Quick Settings keeps the menu's actor in its overlay otherwise
        });
        this.refresh();
    }

    vfunc_clicked() {
        this.menu.open();
    }

    /** Re-reads every stream soon; calls in quick succession (a slider being dragged) collapse into one. */
    refresh() {
        if (this._refreshId)
            return;
        this._refreshId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, REFRESH_DELAY_MS, () => {
            this._refreshId = 0;
            this._load().catch(e => this._loadFailed(e));
            return GLib.SOURCE_REMOVE;
        });
    }

    /** As tall as the list, up to the room left on screen below this row; past that it scrolls. */
    fitHeight() {
        const [, natural] = this._list.get_preferred_height(-1);
        this._scroll.height = Math.min(natural, this._roomBelow());
    }

    /** The playback items of `app` (a Shell.App), for the shortcuts. */
    itemsFor(app) {
        return [...this._items.values()].filter(i => i.row.kind === 'playback' && i.row.app?.id === app.get_id());
    }

    /** A bold title and an arrow at the end, as in GNOME's Background Apps row. */
    _buildRow() {
        this._title = new St.Label({style_class: 'quick-toggle-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const box = new St.BoxLayout({x_expand: true});
        box.add_child(this._title);
        box.add_child(new St.Icon({style_class: 'quick-toggle-icon', icon_name: 'go-next-symbolic'}));
        this.set_child(box);
        this.label_actor = this._title;
    }

    /** Header, the scrolling list of apps (or a line saying there are none), and "Sound Settings". */
    _buildMenu() {
        this._list = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._scroll = new St.ScrollView({
            child: this._list,
            style_class: 'vfade', // GNOME's fade at a scrolled edge: tells there is more
            x_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });

        this.menu.setHeader(APPS_ICON, 'Apps Using Sound');
        const listSection = new PopupMenu.PopupMenuSection();
        listSection.actor.add_child(this._scroll);
        this.menu.addMenuItem(listSection);
        this._empty = new PopupMenu.PopupMenuItem('No apps are using sound', {reactive: false});
        // The family owl, asleep, beside the empty row; it goes away with the row.
        this._empty.insert_child_below(new Owl({mood: 'nap'}), this._empty.label);
        this.menu.addMenuItem(this._empty);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addSettingsAction('Sound Settings', 'gnome-sound-panel.desktop');
        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open) {
                this.fitHeight(); // the screen may have changed since
            } else {
                this._items.forEach(i => i.setExpanded(false));
                this._syncVisibility();
            }
        });
    }

    async _load() {
        const generation = ++this._generation;
        const rows = await loadRows(this._control, this._cancellable);
        // A later refresh may have finished first, or the row may be gone.
        if (generation === this._generation && !this._cancellable.is_cancelled())
            this._show(rows);
    }

    _loadFailed(e) {
        if (isCancelled(e))
            return;
        console.error(`Dial: couldn't list the sound streams: ${e.message}`);
        if (!this._warned) {
            this._warned = true;
            Main.notifyError("Dial couldn't list the apps using sound", e.message);
        }
    }

    _show(rows) {
        const layout = this._layout(rows);
        this._syncItems(layout);
        this._syncList(layout);
        this._syncTitle(layout);
        this._scroll.visible = rows.length > 0;
        this._empty.visible = rows.length === 0;
        this._syncVisibility();
    }

    /**
     * The list in order, as {key, row} for apps and {key, text} for separators: playback, then a "Recording"
     * separator and the microphone apps; apps on the same device together, the default device first.
     */
    _layout(rows) {
        const layout = [];
        for (const [kind, k] of Object.entries(KINDS)) {
            const kindRows = rows.filter(r => r.kind === kind);
            if (!kindRows.length)
                continue;
            if (k.title)
                layout.push({key: `title:${kind}`, text: k.title});
            const defaultIndex = k.defaultDevice(this._control)?.get_index();
            kindRows.sort((a, b) => (b.device === defaultIndex) - (a.device === defaultIndex) ||
                a.deviceLabel.localeCompare(b.deviceLabel) || a.name.localeCompare(b.name));
            layout.push(...kindRows.map(row => ({key: row.key, row})));
        }
        return layout;
    }

    /** One AppItem per app, kept across refreshes so a slider being dragged isn't replaced. */
    _syncItems(layout) {
        const keys = new Set(layout.map(l => l.key));
        for (const [key, item] of this._items) {
            if (!keys.has(key)) {
                item.destroy();
                this._items.delete(key);
            }
        }
        for (const {key, row} of layout.filter(l => l.row)) {
            if (!this._items.has(key)) {
                this._items.set(key, new AppItem(this._control, {
                    onExpand: i => this._expand(i),
                    onMove: (r, index, label) => this._move(r, index, label),
                }));
            }
            this._items.get(key).update(row);
        }
    }

    /** Rebuilds the list only when its order changes, so a slider being dragged stays under the pointer. */
    _syncList(layout) {
        const shape = layout.map(l => l.key).join('\n');
        if (shape === this._shape)
            return;
        this._shape = shape;
        this._headers.forEach(h => h.destroy());
        this._headers = [];
        this._list.remove_all_children(); // the items survive, held by this._items
        for (const l of layout) {
            if (l.row) {
                this._list.add_child(this._items.get(l.key));
            } else {
                const header = new PopupMenu.PopupSeparatorMenuItem(l.text);
                this._headers.push(header);
                this._list.add_child(header);
            }
        }
        this.fitHeight();
    }

    /** "4 Apps Using Sound": an app on two devices, or playing and recording, counts once. */
    _syncTitle(layout) {
        const names = [...new Set(layout.filter(l => l.row).map(l => l.row.name))];
        this._count = names.length;
        this._title.text = names.length === 0 ? 'No Apps Using Sound'
            : `${names.length} ${names.length === 1 ? 'App' : 'Apps'} Using Sound`;
        this.accessible_name = names.length ? `${this._title.text}: ${names.join(', ')}` : this._title.text;
    }

    /** GNOME hides a row only while its menu is closed; hiding it under an open menu misplaces the menu. */
    _syncVisibility() {
        this.visible = this.menu.isOpen || this._count > 0;
    }

    /** One device list open at a time; a second click on the same app closes it. */
    _expand(item) {
        const expand = !item.expanded;
        this._items.forEach(i => i.setExpanded(i === item && expand));
        this.fitHeight();
        if (expand)
            ensureActorVisibleInScrollView(this._scroll, item);
    }

    async _move(row, deviceIndex, label) {
        this._items.forEach(i => i.setExpanded(false));
        this.fitHeight();
        try {
            await moveRow(row, deviceIndex, this._cancellable);
        } catch (e) {
            if (isCancelled(e))
                return;
            // pactl's words for a device that went away between opening the list and clicking it
            const gone = e.message.includes('No such entity');
            Main.notifyError(`Couldn't move ${row.name} to ${label}`,
                gone ? `${label} was disconnected. Pick another device.` : e.message);
        }
        this.refresh();
    }

    _roomBelow() {
        const monitor = Main.layoutManager.primaryMonitor;
        const [, rowY] = this.get_transformed_position();
        const [, menuHeight] = this.menu.box.get_preferred_height(-1);
        const chrome = menuHeight - this._scroll.height; // the menu's header, footer and padding
        const room = monitor.y + monitor.height - (rowY + this.height) - chrome - SCREEN_MARGIN;
        return Math.max(room, MIN_LIST_HEIGHT);
    }
});
