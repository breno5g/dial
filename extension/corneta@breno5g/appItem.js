// One app in the mixer, laid out like GNOME's Background Apps items.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {percent} from './apps.js';
import {KINDS, deviceLabel} from './sound.js';

const UNMUTE_DEFAULT_VOLUME = 0.25; // same as GNOME's own sliders
const FALLBACK_ICON = 'audio-x-generic-symbolic';

/** App icons come as a Gio.Icon from the Shell or as a theme name from the stream, which may not exist. */
export const toGicon = icon =>
    (icon instanceof Gio.Icon ? icon : new Gio.ThemedIcon({names: [icon ?? FALLBACK_ICON, FALLBACK_ICON]}));

/**
 * One app on one device: its colour icon (click to mute), "Name · device", its volume below them, and its devices one
 * click away. `row` comes from loadRows() in sound.js.
 */
export const AppItem = GObject.registerClass(
class AppItem extends St.BoxLayout {
    _init(control, {onExpand, onMove}) {
        super._init({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._control = control;
        this._onMove = onMove;
        this._streams = [];
        this._devicesShape = '';
        this.row = null;

        const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false, style_class: 'background-app-item'});
        item.add_child(this._buildMuteButton());
        item.add_child(this._buildText());
        item.add_child(this._buildExpandButton(onExpand));
        this.add_child(item);

        this._devices = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, visible: false});
        this.add_child(this._devices);

        this.connect('destroy', () => this._watch([]));
    }

    get maxLevel() {
        return this.slider.maximum_value;
    }

    /** The loudest stream's volume, ignoring mute, so unmuting or raising starts from where it was. */
    get level() {
        return Math.max(0, ...this._streams.map(s => s.volume)) / this._control.get_vol_max_norm();
    }

    get muted() {
        return this._streams.length > 0 && this._streams.every(s => s.is_muted);
    }

    get expanded() {
        return this._devices.visible;
    }

    update(row) {
        this.row = row;
        this._name.text = row.name;
        this._device.text = ` · ${row.deviceLabel}`;
        this.slider.accessible_name = `${row.name} volume`;
        this._watch(row.streams);
        if (this.expanded)
            this._fillDevices(); // a device may have come or gone
    }

    setLevel(level) {
        const volume = level * this._control.get_vol_max_norm();
        for (const stream of this._streams) {
            // Same rule as GNOME's sliders: all the way down means muted.
            stream.set_volume(volume < 1 ? 0 : Math.round(volume));
            if (stream.is_muted !== (volume < 1))
                stream.change_is_muted(volume < 1);
            stream.push_volume();
        }
    }

    setMuted(muted) {
        for (const stream of this._streams) {
            if (!muted && stream.volume === 0) {
                stream.set_volume(UNMUTE_DEFAULT_VOLUME * this._control.get_vol_max_norm());
                stream.push_volume();
            }
            stream.change_is_muted(muted);
        }
    }

    setExpanded(expanded) {
        this._devices.visible = expanded;
        this._expandIcon.icon_name = expanded ? 'pan-up-symbolic' : 'pan-down-symbolic';
        this._devicesShape = '';
        if (expanded)
            this._fillDevices();
        else
            this._devices.destroy_all_children();
    }

    _buildMuteButton() {
        this._icon = new St.Icon({style_class: 'popup-menu-icon'});
        this._mute = new St.Button({child: this._icon, style_class: 'icon-button flat corneta-mute', can_focus: true,
            y_align: Clutter.ActorAlign.CENTER});
        this._mute.connect('clicked', () => this.setMuted(!this.muted));
        return this._mute;
    }

    /** "Name · device" above the slider and its percentage. */
    _buildText() {
        const title = new St.BoxLayout();
        this._name = new St.Label({style_class: 'title'});
        this._device = new St.Label({style_class: 'subtitle', y_align: Clutter.ActorAlign.CENTER});
        title.add_child(this._name);
        title.add_child(this._device);

        this.slider = new Slider(0);
        this.slider.maximum_value = this._control.get_vol_max_amplified() / this._control.get_vol_max_norm();
        this.slider.addMark(1);
        this._sliderChangedId = this.slider.connect('notify::value', () => {
            this.setLevel(this.slider.value);
            this._percent.text = percent(this.slider.value);
        });
        this._percent = new St.Label({style_class: 'corneta-percent', y_align: Clutter.ActorAlign.CENTER});
        const volume = new St.BoxLayout({x_expand: true});
        volume.add_child(new St.Bin({child: this.slider, x_expand: true, style_class: 'corneta-slider'}));
        volume.add_child(this._percent);

        const text = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true,
            y_align: Clutter.ActorAlign.CENTER});
        text.add_child(title);
        text.add_child(volume);
        return text;
    }

    _buildExpandButton(onExpand) {
        this._expandIcon = new St.Icon({icon_name: 'pan-down-symbolic'});
        const button = new St.Button({child: this._expandIcon, style_class: 'icon-button', can_focus: true,
            y_align: Clutter.ActorAlign.CENTER, accessible_name: 'Choose device'});
        button.connect('clicked', () => onExpand(this));
        return button;
    }

    /** The devices of this app's kind, with a check on the current one. */
    _fillDevices() {
        const devices = KINDS[this.row.kind].devices(this._control)
            .map(d => ({index: d.get_index(), label: deviceLabel(this._control, d)}))
            .sort((a, b) => a.label.localeCompare(b.label));
        // Rebuilt only when something changed, so the item under the pointer stays put.
        const shape = `${this.row.device}|${devices.map(d => `${d.index}:${d.label}`).join('|')}`;
        if (shape === this._devicesShape)
            return;
        this._devicesShape = shape;
        this._devices.destroy_all_children();
        for (const {index, label} of devices) {
            const item = new PopupMenu.PopupMenuItem(label);
            item.setOrnament(index === this.row.device ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            item.connect('activate', () => this._onMove(this.row, index, label));
            this._devices.add_child(item);
        }
    }

    _watch(streams) {
        for (const stream of this._streams)
            stream.disconnectObject(this);
        this._streams = streams;
        for (const stream of streams) {
            stream.connectObject(
                'notify::volume', () => this._sync(),
                'notify::is-muted', () => this._sync(), this);
        }
        if (streams.length)
            this._sync();
    }

    _sync() {
        const {muted} = this;
        const level = muted ? 0 : this.level;
        this.slider.block_signal_handler(this._sliderChangedId);
        this.slider.value = level;
        this.slider.unblock_signal_handler(this._sliderChangedId);
        this._percent.text = percent(level);
        this._icon.gicon = toGicon(this.row.icon);
        this._icon.opacity = muted ? 100 : 255; // a faded app icon, like GNOME greys out what is off
        this._mute.accessible_name = `${muted ? 'Unmute' : 'Mute'} ${this.row.name}`;
    }
});
