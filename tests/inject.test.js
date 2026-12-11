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
import { test } from 'node:test';
import assert from 'node:assert/strict';

const KEY = 'yt-player-volume';
const DAY = 24 * 3600 * 1000;
/** A record in the exact shape YouTube stores. */
const record = (volume, muted, creation, expiration = Date.now() + 30 * DAY) =>
  JSON.stringify({ data: JSON.stringify({ volume, muted }), expiration, creation });

const docHandlers = {};
const winHandlers = {};
const winOptions = {};
let vol = 50;
let muted = false;
let playerPresent = true;
const player = {
  getVolume: () => vol, isMuted: () => muted,
  setVolume: (v) => { vol = v; }, mute: () => { muted = true; }, unMute: () => { muted = false; }
};
const attrs = {};
const makeStorage = () => {
  const data = {};
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
};
const local = makeStorage();
const session = makeStorage();

globalThis.document = {
  addEventListener: (t, f) => { docHandlers[t] = f; },
  getElementById: (id) => (id === 'movie_player' && playerPresent ? player : null),
  documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => (k in attrs ? attrs[k] : null), removeAttribute: (k) => { delete attrs[k]; } }
};
globalThis.window = {
  localStorage: local,
  sessionStorage: session,
  addEventListener: (t, f, o) => { winHandlers[t] = f; winOptions[t] = o; }
};

// State before the script loads: this tab remembers 50 from long ago, while
// another tab has since set 10. This is the two-tab case that lost the volume.
session.data[KEY] = record(50, false, 1000);
local.data[KEY] = record(10, false, 2000);

await import('../src/content/inject.js');

test('at page start the newer shared record replaces the tab\'s stale copy', () => {
  assert.equal(session.data[KEY], local.data[KEY]);
  assert.equal(JSON.parse(JSON.parse(session.data[KEY]).data).volume, 10);
});

test('an in-page navigation applies a newer shared volume to the running player', () => {
  vol = 10; muted = false;
  local.data[KEY] = record(35, false, 3000);
  docHandlers['yt-navigate-finish']();
  assert.equal(vol, 35);
  assert.equal(session.data[KEY], local.data[KEY]);
});

test('a newer shared record also carries the mute state', () => {
  local.data[KEY] = record(35, true, 4000);
  docHandlers['yt-navigate-finish']();
  assert.equal(muted, true);
  local.data[KEY] = record(35, false, 5000);
  docHandlers['yt-navigate-finish']();
  assert.equal(muted, false);
});

test('nothing changes when the tab\'s copy is already the newest', () => {
  vol = 80;
  session.data[KEY] = record(80, false, 9000);
  local.data[KEY] = record(20, false, 8000);
  docHandlers['yt-navigate-finish']();
  assert.equal(vol, 80);
  assert.equal(JSON.parse(JSON.parse(session.data[KEY]).data).volume, 80);
});

test('expired or malformed shared records are ignored', () => {
  vol = 80;
  local.data[KEY] = record(5, false, 99000, Date.now() - 1000);
  docHandlers['yt-navigate-finish']();
  assert.equal(vol, 80);
  local.data[KEY] = '{not json';
  docHandlers['yt-navigate-finish']();
  assert.equal(vol, 80);
});

test('a back/forward-cache restore syncs, an ordinary pageshow does not', () => {
  vol = 80;
  local.data[KEY] = record(25, false, 100000);
  winHandlers.pageshow({ persisted: false });
  assert.equal(vol, 80);
  winHandlers.pageshow({ persisted: true });
  assert.equal(vol, 25);
});

test('with no player yet, the record is still adopted for when it starts', () => {
  playerPresent = false;
  local.data[KEY] = record(60, false, 200000);
  docHandlers['yt-navigate-finish']();
  assert.equal(session.data[KEY], local.data[KEY]);
  playerPresent = true;
});

test('volume-set applies the value from the attribute and unmutes', () => {
  muted = true;
  attrs['data-yte-set-volume'] = '65';
  docHandlers['yte-volume-set']();
  assert.equal(vol, 65);
  assert.equal(muted, false);
});

test('the volume is persisted to both storages in the format YouTube uses', () => {
  const rec = JSON.parse(local.data[KEY]);
  assert.deepEqual(JSON.parse(rec.data), { volume: 65, muted: false });
  assert.equal(rec.expiration - rec.creation, 30 * DAY);
  assert.equal(session.data[KEY], local.data[KEY]);
});

test('a wheel change in this tab is not "newer" than itself on the next navigation', () => {
  const before = session.data[KEY];
  docHandlers['yt-navigate-finish']();
  assert.equal(vol, 65);
  assert.equal(session.data[KEY], before);
});

test('a missing attribute is ignored', () => {
  delete attrs['data-yte-set-volume'];
  docHandlers['yte-volume-set']();
  assert.equal(vol, 65);
});

test('volume-get publishes the current state', () => {
  docHandlers['yte-volume-get']();
  assert.deepEqual(JSON.parse(attrs['data-yte-volume']), { volume: 65, muted: false });
});

test('quality-get publishes the label, auto mode and best playable quality, only on change', () => {
  let preferred = 'auto';
  player.getPlaybackQualityLabel = () => '1080p60';
  player.getPreferredQuality = () => preferred;
  // As YouTube returns it: Premium-only formats are listed but not playable.
  player.getAvailableQualityData = () => [
    { qualityLabel: '2160p60 Premium', isPlayable: false },
    { qualityLabel: '1080p60', isPlayable: true },
    { qualityLabel: '1440p60', isPlayable: true },
    { qualityLabel: '480p', isPlayable: true }
  ];
  const read = () => JSON.parse(attrs['data-yte-quality']);
  let writes = 0;
  const realSet = document.documentElement.setAttribute;
  document.documentElement.setAttribute = (k, v) => { if (k === 'data-yte-quality') writes++; realSet(k, v); };
  docHandlers['yte-quality-get']();
  assert.deepEqual(read(), { label: '1080p60', auto: true, best: '1440p60' });
  docHandlers['yte-quality-get']();
  assert.equal(writes, 1, 'an unchanged state is not rewritten');
  preferred = 'hd1080';
  docHandlers['yte-quality-get']();
  assert.equal(read().auto, false, 'picked by hand');
  player.getPlaybackQualityLabel = () => { throw new Error('not ready'); };
  docHandlers['yte-quality-get']();
  assert.equal(read().label, '');
  document.documentElement.setAttribute = realSet;
  delete player.getPlaybackQualityLabel;
  delete player.getPreferredQuality;
  delete player.getAvailableQualityData;
});

test('live-get publishes the rewindable window only for a stream that is live now', () => {
  player.getVideoData = () => ({ isLive: true });
  player.getProgressState = () => ({ offset: 10, seekableStart: 20, seekableEnd: 500, isAtLiveHead: true, current: 500 });
  docHandlers['yte-live-get']();
  assert.deepEqual(JSON.parse(attrs['data-yte-live']), { offset: 10, start: 20, end: 500, atEdge: true });
  // The recording of a past stream is an ordinary video.
  player.getVideoData = () => ({ isLive: false });
  docHandlers['yte-live-get']();
  assert.equal('data-yte-live' in attrs, false);
  player.getVideoData = () => { throw new Error('not ready'); };
  docHandlers['yte-live-get']();
  assert.equal('data-yte-live' in attrs, false);
  delete player.getVideoData;
  delete player.getProgressState;
});

// ---- Wheel interceptor ----
const wheelEvent = (opts = {}) => {
  const inPlayer = opts.inPlayer !== false;
  const inGrid = !!opts.inGrid;
  const inMenu = !!opts.inMenu;
  const ev = {
    deltaY: opts.deltaY ?? 100, deltaMode: 0, ctrlKey: !!opts.ctrl, metaKey: false,
    prevented: false, stopped: false,
    target: { closest: (sel) => (sel === '#movie_player' ? (inPlayer ? {} : null) : sel === '.ytp-fullscreen-grid' ? (inGrid ? {} : null) : sel === '.ytp-popup' ? (inMenu ? {} : null) : null) },
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; }
  };
  return ev;
};
let forwarded = 0;
globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
document.dispatchEvent = (e) => { if (e.type === 'yte-wheel') forwarded++; };

test('the interceptor is registered on window in the capture phase', () => {
  assert.equal(typeof winHandlers.wheel, 'function');
  assert.equal(winOptions.wheel.capture, true);
  assert.equal(winOptions.wheel.passive, false);
});

test('with wheel volume off, wheels pass through to YouTube untouched', () => {
  delete attrs['data-yte-wheel'];
  const ev = wheelEvent();
  winHandlers.wheel(ev);
  assert.equal(ev.prevented || ev.stopped, false);
});

test('with wheel volume on, a wheel over the player is stopped before YouTube and forwarded', () => {
  attrs['data-yte-wheel'] = 'on';
  forwarded = 0;
  const ev = wheelEvent({ deltaY: 100 });
  winHandlers.wheel(ev);
  assert.equal(ev.prevented, true);
  assert.equal(ev.stopped, true, 'YouTube must not see it, or fullscreen scrolls to suggestions');
  assert.equal(forwarded, 1);
  assert.equal(attrs['data-yte-wheel-event'], '100,0');
});

test('wheels outside the player, ctrl+wheel, an open suggestions grid and YouTube menus pass through', () => {
  forwarded = 0;
  for (const ev of [wheelEvent({ inPlayer: false }), wheelEvent({ ctrl: true }), wheelEvent({ inGrid: true }), wheelEvent({ inMenu: true })]) {
    winHandlers.wheel(ev);
    assert.equal(ev.prevented || ev.stopped, false);
  }
  assert.equal(forwarded, 0);
});
