/*
 * Minimal Bar for YouTube
 * Copyright (C) 2026 Anas Ibn Bari
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or (at your
 * option) any later version. See the LICENSE file for details.
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
/**
 * Integration: the real entry point wired against a fake YouTube DOM. Checks
 * that settings gate the wheel-volume feature live and that navigation
 * re-initialises both features.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeEl, fakeChromeStorage, tick } from './helpers/fakeDom.js';

globalThis.chrome = fakeChromeStorage();
await chrome.storage.sync.set({ scrollVolume: false });

const video = { duration: NaN, currentTime: 0, volume: 0.5, muted: false, isConnected: true };
const player = fakeEl({ querySelector: (s) => (s === 'video.html5-main-video' ? video : null) });
const docListeners = {};
const cssVars = {};
const htmlAttrs = {};
globalThis.window = { location: { href: 'https://www.youtube.com/watch?v=abc', pathname: '/watch' } };
globalThis.document = {
  readyState: 'complete',
  body: {},
  documentElement: {
    style: { setProperty: (k, v) => { cssVars[k] = v; } },
    setAttribute: (k, v) => { htmlAttrs[k] = v; },
    removeAttribute: (k) => { delete htmlAttrs[k]; },
    getAttribute: () => null
  },
  getElementById: (id) => (id === 'movie_player' ? player : null),
  addEventListener: (t, f) => { docListeners[t] = f; },
  removeEventListener: (t) => { delete docListeners[t]; },
  createElement: fakeEl,
  createElementNS: () => fakeEl(),
  dispatchEvent() {}
};
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
globalThis.CustomEvent = class { constructor(type) { this.type = type; } };

await import('../src/content/index.js');
await tick();

const overlayCount = () => player.children.filter((c) => c.className === 'yte-progress-overlay').length;
const hasWheel = () => typeof player.listeners.wheel === 'function';

test('settings are applied before the first video is wired up', () => {
  assert.equal(cssVars['--yte-bar-height'], '3px');
  assert.equal(overlayCount(), 1, 'progress overlay attached');
  assert.equal(hasWheel(), false, 'wheel volume stays off when disabled');
});

test('enabling wheel volume in settings attaches it to the current video', async () => {
  await chrome.storage.sync.set({ scrollVolume: true });
  await tick();
  assert.equal(hasWheel(), true);
});

test('disabling it detaches immediately', async () => {
  await chrome.storage.sync.set({ scrollVolume: false });
  await tick();
  assert.equal(hasWheel(), false);
});

test('size changes apply live without touching wheel volume', async () => {
  await chrome.storage.sync.set({ barHeight: 8 });
  await tick();
  assert.equal(cssVars['--yte-bar-height'], '8px');
  assert.equal(hasWheel(), false);
});

test('label backdrop and positions apply live', async () => {
  assert.equal(cssVars['--yte-label-bg-opacity'], '0.72');
  assert.equal(htmlAttrs['data-yte-layout'], 'bottom-left bottom-right bottom-right');
  await chrome.storage.sync.set({ labelBgOpacity: 30, timePosition: 'top-left' });
  await tick();
  assert.equal(cssVars['--yte-label-bg-opacity'], '0.3');
  assert.equal(htmlAttrs['data-yte-layout'], 'bottom-left bottom-right top-left');
  await chrome.storage.sync.set({ timePosition: 'bottom-right' });
  await tick();
});

test('a "swap sides" choice saved by 1.2 or 1.3 still shows swapped', async () => {
  const fresh = fakeChromeStorage();
  await fresh.storage.sync.set({ swapLabels: true, barHeight: 4 });
  const saved = globalThis.chrome;
  globalThis.chrome = fresh;
  const { YteSettings } = await import('../src/common/settings.js');
  const loaded = await YteSettings.load();
  globalThis.chrome = saved;
  assert.deepEqual([loaded.chapterPosition, loaded.qualityPosition, loaded.timePosition],
    ['bottom-right', 'bottom-left', 'bottom-left']);
  assert.equal(loaded.barHeight, 4);
});

test('dragging a popup slider updates the page live without saving', async () => {
  const { YteSettings } = await import('../src/common/settings.js');
  const saved = await YteSettings.load();
  await YteSettings.preview({ ...saved, labelBgOpacity: 15, barHeight: 9 });
  await tick();
  assert.equal(cssVars['--yte-label-bg-opacity'], '0.15');
  assert.equal(cssVars['--yte-bar-height'], '9px');
  assert.deepEqual(await YteSettings.load(), saved, 'nothing written to sync');
  assert.equal(hasWheel(), false, 'a preview never toggles features');
  // Releasing saves, and the saved values take over.
  await YteSettings.save({ labelBgOpacity: 15 });
  await tick();
  assert.equal(cssVars['--yte-label-bg-opacity'], '0.15');
  assert.equal(cssVars['--yte-bar-height'], saved.barHeight + 'px');
  await YteSettings.save({ labelBgOpacity: 72 });
  await tick();
});

test('the volume step setting reaches the wheel handler, live', async () => {
  await chrome.storage.sync.set({ scrollVolume: true, volumeStep: 10 });
  await tick();
  // The fake page has no bridge, so the handler reads 50 from the <video>.
  const notchUp = () => player.listeners.wheel({ deltaY: -100, deltaMode: 0, ctrlKey: false, metaKey: false, preventDefault() {}, stopPropagation() {} });
  notchUp();
  assert.equal(htmlAttrs['data-yte-set-volume'], '60');
  await chrome.storage.sync.set({ volumeStep: 2 });
  await tick();
  notchUp();
  assert.equal(htmlAttrs['data-yte-set-volume'], '52');
  await chrome.storage.sync.set({ volumeStep: 5 });
  await tick();
});

test('navigating to another video re-initialises both features', async () => {
  await chrome.storage.sync.set({ scrollVolume: true });
  await tick();
  window.location.href = 'https://www.youtube.com/watch?v=def';
  docListeners['yt-navigate-finish']();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(overlayCount(), 1, 'old overlay removed, new one attached');
  assert.equal(hasWheel(), true);
});
