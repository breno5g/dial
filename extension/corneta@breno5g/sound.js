// The system's sound streams: Gvc (the Shell's mixer) changes volume and mute; pactl tells which device, process and
// client each stream has, and moves streams, which Gvc can't.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gvc from 'gi://Gvc';
import Shell from 'gi://Shell';

import {
    appForPid, groupRows, identify, listArgs, moveArgs, parseFlatpakIds, parsePpid, parseStreams,
} from './apps.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

export const KINDS = {
    playback: {
        streams: c => c.get_sink_inputs(),
        devices: c => c.get_sinks(),
        defaultDevice: c => c.get_default_sink(),
    },
    recording: {
        title: 'Recording',
        streams: c => c.get_source_outputs(),
        // A monitor records what a speaker plays; it isn't a microphone.
        devices: c => c.get_sources().filter(d => !d.get_name()?.endsWith('.monitor')),
        defaultDevice: c => c.get_default_source(),
    },
};

export const isCancelled = e => e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);

/**
 * Every app using sound, one row per app and device:
 * {key, kind, device, deviceLabel, name, icon, app, indexes, streams}, where `streams` are Gvc streams.
 */
export async function loadRows(control, cancellable) {
    if (control.get_state() !== Gvc.MixerControlState.READY)
        return [];
    const flatpakIds = parseFlatpakIds(await run(listArgs('clients'), cancellable));
    const rows = [];
    for (const [kind, k] of Object.entries(KINDS)) {
        const json = await run(listArgs(kind), cancellable);
        const gvc = new Map(k.streams(control).filter(s => !s.is_event_stream).map(s => [s.get_index(), s]));
        const devices = new Map(k.devices(control).map(d => [d.get_index(), d]));
        const streams = parseStreams(json, kind).filter(s => gvc.has(s.index) && devices.has(s.device));
        for (const row of groupRows(streams, s => identify(s, findApp(s, flatpakIds)))) {
            rows.push({
                ...row,
                kind,
                key: `${kind}:${row.key}`,
                streams: row.indexes.map(i => gvc.get(i)),
                deviceLabel: deviceLabel(control, devices.get(row.device)),
            });
        }
    }
    return rows;
}

/** Sends every stream of `row` to the device with index `deviceIndex`. */
export async function moveRow(row, deviceIndex, cancellable) {
    for (const index of row.indexes)
        await run(moveArgs(row.kind, index, String(deviceIndex)), cancellable);
}

/** A device as GNOME names it in its own sound menu ("Speakers – Ryzen HD Audio Controller"). */
export function deviceLabel(control, device) {
    const ui = control.lookup_device_from_stream(device);
    if (!ui)
        return device.get_description();
    return ui.origin ? `${ui.description} – ${ui.origin}` : ui.description;
}

async function run(argv, cancellable) {
    const proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    const [out, err] = await proc.communicate_utf8_async(null, cancellable);
    if (!proc.get_successful())
        throw new Error(err.trim() || `${argv.slice(0, 2).join(' ')} failed`);
    return out;
}

/** The Shell app a stream belongs to, as `identify()` expects it, or null. */
function findApp(stream, flatpakIds) {
    const tracker = Shell.WindowTracker.get_default();
    const apps = Shell.AppSystem.get_default();
    const flatpakId = flatpakIds.get(stream.client);
    const app = (flatpakId && apps.lookup_app(`${flatpakId}.desktop`)) ??
        appForPid(stream.pid, readPpid, pid => tracker.get_app_from_pid(pid)) ??
        (stream.binary &&
            (apps.lookup_desktop_wmclass(stream.binary) ?? apps.lookup_heuristic_basename(`${stream.binary}.desktop`)));
    return app ? {id: app.get_id(), name: app.get_name(), icon: app.get_icon()} : null;
}

function readPpid(pid) {
    try {
        const [, bytes] = GLib.file_get_contents(`/proc/${pid}/stat`);
        return parsePpid(new TextDecoder().decode(bytes));
    } catch {
        return null; // the process is gone
    }
}
