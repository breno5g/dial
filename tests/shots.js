// Screenshots of every approved state, taken inside a headless GNOME Shell.
// Run through tests/shots.sh, which also cleans up the fake devices and apps if this script dies.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionType} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

const ROOT = GLib.getenv('CORNETA_ROOT');
const OUT = `${ROOT}/tests/shots`;
const UUID = 'corneta@breno5g';
const NORM = 65536;

const say = (...a) => console.log('SHOTS', ...a);
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));

async function exec(argv) {
    const proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    const [out, err] = await proc.communicate_utf8_async(null, null);
    if (!proc.get_successful())
        throw new Error(`${argv.join(' ')}: ${err}`);
    return out.trim();
}

/** A silent device: nothing played on it reaches the speakers. The whole value is quoted, or spaces cut it short. */
const device = (name, description, cls = null) => exec(['pactl', 'load-module', 'module-null-sink', `sink_name=${name}`,
    `sink_properties='device.description="${description}"'`, ...(cls ? [`media.class=${cls}`] : [])]);

/** A fake app stream; application.id keeps WirePlumber from saving its volume under the real app's name. */
function stream({name, binary, icon, target, volume = 1, record = false}) {
    const launcher = new Gio.SubprocessLauncher();
    if (record)
        launcher.set_stdout_file_path('/dev/null');
    else
        launcher.set_stdin_file_path('/dev/zero');
    return launcher.spawnv(['pacat', record ? '--record' : '--playback', `--device=${target}`,
        `--volume=${Math.round(volume * NORM)}`,
        `--property=application.name=${name}`, `--property=application.process.binary=${binary}`,
        `--property=application.id=corneta.test.${binary}`, '--property=corneta.test=1',
        ...(icon ? [`--property=application.icon_name=${icon}`] : [])]);
}

const quickSettings = () => Main.panel.statusArea.quickSettings;
const corneta = () => Main.extensionManager.lookup(UUID).stateObj;
const mixer = () => corneta()._mixer;
const slider = (name, kind = 'playback') =>
    [...mixer()._items.values()].find(s => s.row.name === name && s.row.kind === kind);
const app = id => Shell.AppSystem.get_default().lookup_app(id);

async function shot(name, area = 'panel') {
    await sleep(700);
    const stream = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    const shooter = new Shell.Screenshot();
    if (area === 'panel') {
        const {width} = global.stage;
        await shooter.screenshot_area(width - 560, 0, 560, global.stage.height, stream);
    } else {
        await shooter.screenshot(false, stream);
    }
    stream.close(null);
    say('saved', name);
}

async function openPanel() {
    quickSettings().menu.open(false);
    await sleep(400);
}

async function openMixer() {
    await openPanel();
    mixer().menu.open(false);
    await sleep(400);
}

function closeAll() {
    mixer().menu.close(false);
    quickSettings().menu.close(false);
}

async function main() {
    await sleep(1500);
    Main.overview.hide();

    const manager = Main.extensionManager;
    const ext = manager.createExtensionObject(UUID, Gio.File.new_for_path(`${ROOT}/extension/${UUID}`), ExtensionType.PER_USER);
    await manager.loadExtension(ext);
    manager.enableExtension(UUID);
    await sleep(800);
    say('extension state', ext.state, ext.error);

    await device('corneta_test_speakers', 'Speakers');
    await device('corneta_test_sony', 'Sony WH-1000XM4');
    await device('corneta_test_mic', 'Built-in microphone', 'Audio/Source/Virtual');
    const main = [
        stream({name: 'Firefox', binary: 'firefox', target: 'corneta_test_speakers', volume: 0.8}),
        stream({name: 'Firefox', binary: 'firefox', target: 'corneta_test_speakers', volume: 0.8}),
        stream({name: 'Firefox', binary: 'firefox', target: 'corneta_test_speakers', volume: 0.8}),
        stream({name: 'Discord', binary: 'discord', icon: 'discord', target: 'corneta_test_speakers', volume: 0.55}),
        // pacat only takes ASCII in properties; real apps send UTF-8.
        stream({name: 'Counter-Strike 2 - Steam Runtime (Proton Experimental)', binary: 'cs2', target: 'corneta_test_speakers', volume: 0.35}),
        stream({name: 'Spotify', binary: 'spotify', icon: 'spotify-client', target: 'corneta_test_sony', volume: 1.2}),
    ];
    const discordMic = stream({name: 'Discord', binary: 'discord', icon: 'discord', target: 'corneta_test_mic', record: true});
    await sleep(1500);

    await openPanel();
    await shot('01-panel-row');

    mixer().menu.open(false);
    await shot('02-submenu');

    mixer()._expand(slider('Spotify'));
    await shot('03-devices-expanded');
    mixer()._expand(slider('Spotify'));

    slider('Discord').setMuted(true);
    await shot('03b-muted');
    slider('Discord').setMuted(false);

    const desktop = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    desktop.set_string('color-scheme', 'prefer-light');
    await shot('12-light');
    desktop.reset('color-scheme');

    const extra = ['Telegram', 'Slack', 'VLC media player', 'Steam', 'OBS Studio', 'Zoom Workplace', 'Rhythmbox',
        'A Very Long Application Name That Keeps Going Past The Width Of The Panel (2026 Edition)']
        .map((name, i) => stream({name, binary: `extra${i}`, target: 'corneta_test_speakers', volume: 0.1 * (i + 2)}));
    await sleep(1500);
    await shot('04-many');
    mixer().menu.close(false);
    await shot('04b-many-row');
    extra.forEach(p => p.force_exit());
    closeAll();

    // Shortcuts, with the app passed in: no window has focus in a headless shell.
    corneta()._changeFocusedApp(1, app('firefox.desktop'));
    await shot('08-osd-volume', 'full');
    corneta()._changeFocusedApp(0, app('firefox.desktop'));
    await shot('09-osd-muted', 'full');
    corneta()._changeFocusedApp(0, app('firefox.desktop'));
    corneta()._changeFocusedApp(1, app('org.gnome.Nautilus.desktop'));
    await shot('10-osd-not-playing', 'full');

    // The real key, end to end: nothing has focus, so it says nothing is playing.
    const keyboard = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    for (const [key, state] of [[Clutter.KEY_Super_L, 1], [Clutter.KEY_AudioRaiseVolume, 1], [Clutter.KEY_AudioRaiseVolume, 0], [Clutter.KEY_Super_L, 0]]) {
        keyboard.notify_keyval(GLib.get_monotonic_time(), key, state ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
        await sleep(60);
    }
    await shot('11-osd-from-key', 'full');

    // A device that disappears between opening the menu and clicking it.
    await device('corneta_test_tv', 'LG TV');
    await sleep(800);
    await openMixer();
    mixer()._expand(slider('Spotify'));
    await sleep(500);
    const tvItem = slider('Spotify')._devices.get_children().find(i => i.label?.text?.includes('LG TV'));
    say('tv item found', !!tvItem);
    await exec(['sh', '-c', 'pactl unload-module $(pactl list short modules | grep corneta_test_tv | cut -f1)']);
    tvItem?.emit('activate', Clutter.get_current_event());
    await sleep(1500);
    await shot('07-move-failed', 'full');
    closeAll();

    [main[0], main[1], main[2], main[3], main[4], discordMic].forEach(p => p.force_exit());
    await sleep(1200);
    await openPanel();
    await shot('05-one-app-row');
    mixer().menu.open(false);
    await shot('05b-one-app-submenu');

    // The last app quits while the submenu is open: the row stays until it closes.
    main[5].force_exit();
    await sleep(1200);
    await shot('13-last-app-quit-while-open');
    closeAll();

    await openPanel();
    await shot('06-no-apps');
    closeAll();

    for (let i = 0; i < 3; i++) {
        manager.disableExtension(UUID);
        await sleep(400);
        manager.enableExtension(UUID);
        await sleep(600);
    }
    say('enable/disable cycles done, state', ext.state);

    // Quick Settings Tweaks reorders every QuickToggle; the row must stay right above Background Apps anyway.
    const qst = manager.lookup('quick-settings-tweaks@qwreey');
    if (qst) {
        const schemas = Gio.SettingsSchemaSource.new_from_directory(qst.dir.get_child('schemas').get_path(),
            Gio.SettingsSchemaSource.get_default(), false);
        new Gio.Settings({settings_schema: schemas.lookup('org.gnome.shell.extensions.quick-settings-tweaks', true)})
            .set_boolean('toggles-layout-enabled', true);
        const spotify = stream({name: 'Spotify', binary: 'spotify', icon: 'spotify-client', target: 'corneta_test_sony'});
        manager.enableExtension(qst.uuid);
        await sleep(2000);
        await openPanel();
        const grid = quickSettings().menu._grid.get_children();
        const background = quickSettings()._backgroundApps.quickSettingsItems.at(-1);
        say('with Quick Settings Tweaks, row right above Background Apps:', grid.indexOf(mixer()) === grid.indexOf(background) - 1);
        await shot('14-with-quick-settings-tweaks');
        closeAll();
        spotify.force_exit();
    }
}

export const METRICS = {};
export async function run() {
    try {
        await main();
    } catch (e) {
        logError(e, 'SHOTS failed');
    }
}
