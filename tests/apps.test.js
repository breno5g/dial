// Run: gjs -m tests/apps.test.js
import System from 'system';
import {
    appForPid, groupRows, identify, listArgs, moveArgs, parseFlatpakIds, parsePpid, parseStreams, percent, stepVolume,
} from '../extension/corneta@breno5g/apps.js';

let failed = 0;
function test(name, fn) {
    try {
        fn();
        print(`ok - ${name}`);
    } catch (e) {
        failed++;
        printerr(`not ok - ${name}\n  ${e.message}`);
    }
}
function eq(actual, expected) {
    const a = JSON.stringify(actual), b = JSON.stringify(expected);
    if (a !== b)
        throw new Error(`expected ${b}\n  got      ${a}`);
}

// Shapes copied from `pactl -f json list sink-inputs` on PipeWire 1.6.
const SINK_INPUTS = JSON.stringify([
    {index: 218, sink: 56, client: 90, properties: {'application.name': 'Chromium', 'application.process.id': '376476',
        'application.process.binary': 'youtube-music', 'application.icon_name': 'chromium-browser'}},
    {index: 220, sink: 56, properties: {'application.name': 'Firefox', 'application.process.id': '5000',
        'application.process.binary': 'firefox'}},
    {index: 221, sink: 56, properties: {'application.name': 'Firefox', 'application.process.id': '5000',
        'application.process.binary': 'firefox'}},
    {index: 222, sink: 301, properties: {'application.name': 'Firefox', 'application.process.id': '5000',
        'application.process.binary': 'firefox'}},
    {index: 230, sink: 56, properties: {}},
]);

test('parseStreams reads index, device, pid, binary, name and icon', () => {
    const [yt, , , , bare] = parseStreams(SINK_INPUTS, 'playback');
    eq(yt, {index: 218, device: 56, client: 90, pid: 376476, binary: 'youtube-music', name: 'Chromium', icon: 'chromium-browser'});
    eq(bare, {index: 230, device: 56, client: null, pid: null, binary: null, name: null, icon: null});
});

test('parseStreams reads the source of recording streams', () => {
    const json = JSON.stringify([{index: 7, source: 12, properties: {'application.name': 'Discord'}}]);
    eq(parseStreams(json, 'recording')[0].device, 12);
});

// Shape copied from `pactl -f json list clients` with the Discord Flatpak running.
test('parseFlatpakIds maps each sandboxed client to its app ID', () => {
    const json = JSON.stringify([
        {index: 56, properties: {'application.name': 'gnome-shell', 'pipewire.access': 'unrestricted'}},
        {index: 122, properties: {'application.name': 'discord', 'application.process.id': '215',
            'pipewire.access': 'flatpak', 'pipewire.access.portal.app_id': 'com.discordapp.Discord'}},
    ]);
    eq([...parseFlatpakIds(json)], [[122, 'com.discordapp.Discord']]);
});

test('parsePpid survives spaces and parentheses in the command name', () => {
    eq(parsePpid('376476 (youtube-music) S 376301 376301 0'), 376301);
    eq(parsePpid('42 (Web Content (x)) S 7 42 0'), 7);
    eq(parsePpid(''), null);
});

test('appForPid climbs to the parent that owns the window (Electron audio process)', () => {
    const parents = {376476: 376301, 376301: 1000, 1000: 1};
    const apps = {376301: {id: 'youtube_music.desktop'}};
    eq(appForPid(376476, p => parents[p] ?? null, p => apps[p] ?? null), {id: 'youtube_music.desktop'});
});

test('appForPid gives up at init, on a missing parent or after 8 levels', () => {
    eq(appForPid(5, () => 1, () => null), null);
    eq(appForPid(5, () => null, () => null), null);
    let calls = 0;
    eq(appForPid(100, p => p + 1, () => (calls++, null)), null);
    eq(calls, 8);
    eq(appForPid(null, () => 1, () => ({id: 'x'})), null);
});

test('identify prefers the Shell app, then the binary, then the stream name', () => {
    const stream = {name: 'Chromium', binary: 'youtube-music', icon: 'chromium-browser'};
    const app = {id: 'youtube_music.desktop', name: 'YouTube Music', icon: 'G'};
    eq(identify(stream, app), {key: 'youtube_music.desktop', name: 'YouTube Music', icon: 'G', app});
    eq(identify(stream, null), {key: 'bin:youtube-music', name: 'Chromium', icon: 'chromium-browser', app: null});
    eq(identify({name: null, binary: 'pacat', icon: null}, null).name, 'pacat');
    eq(identify({name: null, binary: null, icon: null}, null), {key: 'bin:Unknown app', name: 'Unknown app', icon: null, app: null});
});

test('groupRows merges an app\'s streams per device and sorts rows by name', () => {
    const streams = parseStreams(SINK_INPUTS, 'playback');
    const rows = groupRows(streams, s => identify(s, null));
    eq(rows.map(r => [r.device, r.name, r.indexes]), [
        [56, 'Chromium', [218]],
        [56, 'Firefox', [220, 221]],
        [56, 'Unknown app', [230]],
        [301, 'Firefox', [222]],
    ]);
    eq(rows[1].key, '56:bin:firefox');
});

test('percent rounds to whole numbers', () => {
    eq(percent(0), '0%');
    eq(percent(0.654), '65%');
    eq(percent(1.5), '150%');
});

test('stepVolume clamps between 0 and the maximum', () => {
    eq(stepVolume(0.97, 0.06, 1.5), 1.03);
    eq(stepVolume(1.48, 0.06, 1.5), 1.5);
    eq(stepVolume(0.03, -0.06, 1.5), 0);
});

test('pactl argv for listing and moving', () => {
    eq(listArgs('playback'), ['pactl', '-f', 'json', 'list', 'sink-inputs']);
    eq(listArgs('recording'), ['pactl', '-f', 'json', 'list', 'source-outputs']);
    eq(listArgs('clients'), ['pactl', '-f', 'json', 'list', 'clients']);
    eq(moveArgs('playback', 218, 'bluez_output.XX'), ['pactl', 'move-sink-input', '218', 'bluez_output.XX']);
    eq(moveArgs('recording', 7, 'alsa_input.pci'), ['pactl', 'move-source-output', '7', 'alsa_input.pci']);
});

if (failed) {
    printerr(`${failed} failed`);
    System.exit(1);
}
