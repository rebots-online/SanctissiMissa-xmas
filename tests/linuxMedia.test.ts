/** The Linux packages can play a reading: plugins bundled, declared and checked (L47.17, §L.47.9). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MEDIA_PLUGIN_DIR, OUTPUT_MEDIA_PLUGINS, REQUIRED_MEDIA_PLUGINS, listMediaPlugins, missingMediaPlugins,
} from '../scripts/verify-linux-media.mjs';

test('an image with every needed plugin and one output passes', () => {
  assert.deepEqual(missingMediaPlugins([...REQUIRED_MEDIA_PLUGINS, 'libgstpulseaudio.so', 'libgstvpx.so']), []);
  assert.deepEqual(missingMediaPlugins([...REQUIRED_MEDIA_PLUGINS, 'libgstalsa.so']), []);
});

test('v3.32.69172, which had no plugin folder, fails naming everything', () => {
  const missing = missingMediaPlugins([]);
  assert.equal(missing.length, REQUIRED_MEDIA_PLUGINS.length + 1);
  assert.ok(missing.includes('libgstapp.so'));
  assert.ok(missing.includes('libgstautodetect.so'));
  assert.equal(missing.at(-1), `one of ${OUTPUT_MEDIA_PLUGINS.join(', ')}`);
});

test('one missing decoder or no output plugin is named', () => {
  const withoutWav = REQUIRED_MEDIA_PLUGINS.filter((name) => name !== 'libgstwavparse.so');
  assert.deepEqual(missingMediaPlugins([...withoutWav, 'libgstpipewire.so']), ['libgstwavparse.so']);
  assert.deepEqual(missingMediaPlugins([...REQUIRED_MEDIA_PLUGINS]), [`one of ${OUTPUT_MEDIA_PLUGINS.join(', ')}`]);
});

test('only the plugin folder is unpacked, and a missing folder lists nothing', () => {
  const folder = mkdtempSync(join(tmpdir(), 'linux-media-test-'));
  const image = join(folder, 'app.AppImage');
  writeFileSync(image, '');
  const calls: string[][] = [];
  try {
    const names = listMediaPlugins(image, (_file, args) => { calls.push(args); });
    assert.deepEqual(calls, [['--appimage-extract', `${MEDIA_PLUGIN_DIR}/*`]]);
    assert.deepEqual(names, []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  assert.throws(() => listMediaPlugins('no-such-file.AppImage', () => {}), /No such file/);
});

test('the bundle settings put the plugins in the AppImage and declare them for deb and rpm', () => {
  const linux = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).bundle.linux;
  assert.equal(linux.appimage.bundleMediaFramework, true);
  assert.deepEqual(linux.deb.depends, ['gstreamer1.0-plugins-base', 'gstreamer1.0-plugins-good']);
  assert.deepEqual(linux.rpm.depends, ['gstreamer1-plugins-base', 'gstreamer1-plugins-good']);
});

test('the Linux build installs the plugins by name and checks the built AppImage', () => {
  const workflow = readFileSync('.github/workflows/hosted-native.yml', 'utf8');
  assert.match(workflow, /apt-get .* install -y .*gstreamer1\.0-plugins-base gstreamer1\.0-plugins-good/);
  const build = workflow.indexOf('bash build_all.sh --platform "$PLATFORM"');
  const check = workflow.indexOf('node scripts/verify-linux-media.mjs "dist/v${VERSION}/sanctissimissa-v${VERSION}-linux-release.AppImage"');
  const upload = workflow.indexOf('name: sanctissimissa-v${{ env.VERSION }}-${{ matrix.platform }}');
  assert.ok(build > 0 && check > build && upload > check);
});
