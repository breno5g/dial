// Pure logic: no Shell imports, so `gjs -m tests/apps.test.js` can load it.

const KINDS = {
    playback: {list: 'sink-inputs', move: 'move-sink-input', device: 'sink'},
    recording: {list: 'source-outputs', move: 'move-source-output', device: 'source'},
    clients: {list: 'clients'},
};

/** Streams from `pactl -f json list sink-inputs|source-outputs`. */
export function parseStreams(json, kind) {
    return JSON.parse(json).map(s => {
        const p = s.properties ?? {};
        const pid = parseInt(p['application.process.id'], 10);
        return {
            index: s.index,
            device: s[KINDS[kind].device],
            client: s.client ?? null,
            pid: Number.isNaN(pid) ? null : pid,
            binary: p['application.process.binary'] ?? null,
            name: p['application.name'] ?? null,
            icon: p['application.icon_name'] ?? null,
        };
    });
}

/**
 * Client index → Flatpak app ID, from `pactl -f json list clients`. A Flatpak app reports a PID from inside its
 * sandbox, useless on the host, but PipeWire tags its clients with the app ID.
 */
export function parseFlatpakIds(json) {
    return new Map(JSON.parse(json)
        .filter(c => c.properties?.['pipewire.access.portal.app_id'])
        .map(c => [c.index, c.properties['pipewire.access.portal.app_id']]));
}

/** The parent PID in a /proc/<pid>/stat line; the command name may hold spaces and parentheses. */
export function parsePpid(stat) {
    const ppid = parseInt(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1], 10);
    return Number.isNaN(ppid) ? null : ppid;
}

/**
 * The app owning `pid` or one of its ancestors: browsers and Electron apps play
 * sound from a child process, while the window belongs to the parent.
 */
export function appForPid(pid, readPpid, lookup, maxDepth = 8) {
    for (let p = pid, i = 0; p > 1 && i < maxDepth; p = readPpid(p), i++) {
        const app = lookup(p);
        if (app)
            return app;
    }
    return null;
}

/** Who a stream belongs to: the Shell app if known, else what the stream says about itself. */
export function identify(stream, app) {
    if (app)
        return {key: app.id, name: app.name, icon: app.icon, app};
    const name = stream.name ?? stream.binary ?? 'Unknown app';
    return {key: `bin:${stream.binary ?? name}`, name, icon: stream.icon, app: null};
}

/** One row per app on each device, sorted by device, then by name. */
export function groupRows(streams, resolve) {
    const rows = new Map();
    for (const stream of streams) {
        const who = resolve(stream);
        const key = `${stream.device}:${who.key}`;
        if (!rows.has(key))
            rows.set(key, {key, device: stream.device, name: who.name, icon: who.icon, app: who.app, indexes: []});
        rows.get(key).indexes.push(stream.index);
    }
    return [...rows.values()].sort((a, b) => a.device - b.device || a.name.localeCompare(b.name));
}

export const percent = level => `${Math.round(level * 100)}%`;

/** Rounded so repeated key presses don't pile up float noise. */
export const stepVolume = (level, step, max) =>
    Math.round(Math.min(Math.max(level + step, 0), max) * 1000) / 1000;

export const listArgs = kind => ['pactl', '-f', 'json', 'list', KINDS[kind].list];

export const moveArgs = (kind, index, deviceName) => ['pactl', KINDS[kind].move, String(index), deviceName];
