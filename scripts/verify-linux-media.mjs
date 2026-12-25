#!/usr/bin/env node
/**
 * The Linux AppImage must carry the GStreamer plugins the web view needs to
 * play a reading (§L.47.9: one audio element per piece, from a WAV blob).
 * Its launcher points GStreamer only at `usr/lib/gstreamer-1.0` inside the
 * image, so a missing plugin there means no sound at all, on any computer.
 * v3.32.69172 shipped without that folder: Listen downloaded the voice and
 * then the page ended with "GStreamer element appsink not found".
 *
 * Usage: node scripts/verify-linux-media.mjs <file.AppImage>
 * Exit 0 when every needed plugin is present; exit 1 naming what is missing.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Folder inside the image that the AppImage launcher gives to GStreamer. */
export const MEDIA_PLUGIN_DIR = 'usr/lib/gstreamer-1.0';

/** Plugins without which a WAV blob cannot be decoded and played by WebKitGTK. */
export const REQUIRED_MEDIA_PLUGINS = Object.freeze([
  'libgstcoreelements.so',
  'libgsttypefindfunctions.so',
  'libgstapp.so',
  'libgstplayback.so',
  'libgstwavparse.so',
  'libgstaudioconvert.so',
  'libgstaudioresample.so',
  'libgstvolume.so',
  'libgstautodetect.so',
]);

/** At least one of these must be present: the plugin that reaches the sound server. */
export const OUTPUT_MEDIA_PLUGINS = Object.freeze([
  'libgstpulseaudio.so',
  'libgstpipewire.so',
  'libgstalsa.so',
]);

/**
 * `names` are the file names found in the image's plugin folder. Returns the
 * names that are missing; for the output group, one entry listing the choices.
 */
export function missingMediaPlugins(names) {
  const present = new Set(names);
  const missing = REQUIRED_MEDIA_PLUGINS.filter((name) => !present.has(name));
  if (!OUTPUT_MEDIA_PLUGINS.some((name) => present.has(name))) {
    missing.push(`one of ${OUTPUT_MEDIA_PLUGINS.join(', ')}`);
  }
  return missing;
}

/** Unpacks only the plugin folder of `appImage` and returns its file names. */
export function listMediaPlugins(appImage, exec = execFileSync) {
  const file = resolve(appImage);
  if (!existsSync(file)) throw new Error(`No such file: ${file}`);
  const work = mkdtempSync(join(tmpdir(), 'linux-media-'));
  try {
    chmodSync(file, 0o755);
    exec(file, ['--appimage-extract', `${MEDIA_PLUGIN_DIR}/*`], { cwd: work, stdio: 'ignore' });
    const folder = join(work, 'squashfs-root', MEDIA_PLUGIN_DIR);
    return existsSync(folder) ? readdirSync(folder) : [];
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const appImage = process.argv[2];
  if (!appImage) {
    console.error('Usage: node scripts/verify-linux-media.mjs <file.AppImage>');
    process.exit(2);
  }
  const names = listMediaPlugins(appImage);
  const missing = missingMediaPlugins(names);
  if (missing.length > 0) {
    console.error(`${appImage} cannot play sound: ${MEDIA_PLUGIN_DIR} holds ${names.length} files and lacks ${missing.join('; ')}.`);
    console.error('Install gstreamer1.0-plugins-base and gstreamer1.0-plugins-good on the build machine and keep bundle.linux.appimage.bundleMediaFramework true.');
    process.exit(1);
  }
  console.log(`${appImage}: ${names.length} files in ${MEDIA_PLUGIN_DIR}, every needed sound plugin present.`);
}
