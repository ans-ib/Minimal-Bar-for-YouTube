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
import { fakeEl } from './helpers/fakeDom.js';

globalThis.document = { createElement: fakeEl };
let rafCb = null;
globalThis.requestAnimationFrame = (fn) => { rafCb = fn; return 1; };
globalThis.cancelAnimationFrame = () => {};

const { NativeControlsEnhancer, formatQuality, describeQuality } = await import('../src/content/progressBar.js');

// YouTube DOM, as captured in docs/youtube-player-dom.example.html: chapter
// widths on the progress bar, and TWO chapter buttons (creator chapters and
// key moments / "In this video"), one of which is hidden with display:none.
let widths = ['18px', '53px', '47px', '0px'];
let buttons = [
  { display: '', disabled: false, cls: [], text: ' Intro ' },
  { display: 'none', disabled: true, cls: ['ytp-chapter-container-disabled'], text: '' }
];
const chapterContents = () => buttons.map((b) => {
  const container = { style: { display: b.display } };
  const button = { disabled: b.disabled, classList: { contains: (c) => b.cls.includes(c) } };
  return { textContent: b.text, closest: (sel) => (sel === '.ytp-chapter-container' ? container : button) };
});
const player = fakeEl({
  querySelector: (sel) => (sel === '.ytp-progress-bar'
    ? { querySelectorAll: () => widths.map((w) => ({ style: { width: w } })) }
    : null),
  querySelectorAll: (sel) => (sel === '.ytp-chapter-container .ytp-chapter-title-content' ? chapterContents() : [])
});
const video = { duration: 100, currentTime: 0 };
const e = new NativeControlsEnhancer(video, player);
e.init();
const fills = () => e.chapterFills.map((s) => s.fill.style.transform);

test('builds one segment per non-empty chapter', () => {
  rafCb(0);
  assert.equal(e.chapterFills.length, 3);
  const total = 18 + 53 + 47;
  assert.ok(Math.abs(e.chapterFills[1].start - (18 / total) * 100) < 1e-9);
  assert.ok(Math.abs(e.chapterFills[2].start - (71 / total) * 100) < 1e-9);
});

test('labels come from the visible chapter button', () => {
  assert.equal(e.chapterLabel.textContent, 'Intro');
  assert.equal(e.timeLabel.textContent, '0:00 / 1:40');
});

test('fills reflect the current time per chapter', () => {
  video.currentTime = 50;
  rafCb(16);
  const f = fills();
  assert.equal(f[0], 'scaleX(1)');
  assert.ok(f[1].startsWith('scaleX(0.'));
  assert.equal(f[2], 'scaleX(0)');
});

test('the grey loaded layer runs to the end of the buffered range holding the playhead', () => {
  const ranges = (list) => ({ length: list.length, start: (i) => list[i][0], end: (i) => list[i][1] });
  const buffers = () => e.chapterFills.map((s) => s.buffer.style.transform);
  video.buffered = ranges([[0, 10], [40, 70]]);
  e.updateBuffered();
  const b = buffers();
  assert.equal(b[0], 'scaleX(1)');
  assert.equal(b[1], 'scaleX(1)');
  assert.ok(b[2].startsWith('scaleX(0.2'), b[2]);
  // A range ahead of the playhead (left over from an earlier seek) is not "loaded from here".
  video.buffered = ranges([[80, 90]]);
  e.updateBuffered();
  assert.equal(buffers()[2], 'scaleX(0)');
  assert.ok(buffers()[1].startsWith('scaleX(0.'));
  delete video.buffered;
  e.updateBuffered();
  assert.ok(buffers()[1].startsWith('scaleX(0.'), 'with nothing buffered it stops at the playhead');
});

test('unchanged progress does not rewrite transforms', () => {
  e.chapterFills.forEach((s) => { s.fill.style.transform = 'UNTOUCHED'; });
  rafCb(32);
  assert.ok(fills().every((v) => v === 'UNTOUCHED'));
});

test('DOM queries are throttled to DOM_POLL_MS', () => {
  buttons[0].text = 'Part 2';
  rafCb(100);
  assert.equal(e.chapterLabel.textContent, 'Intro');
  rafCb(260);
  assert.equal(e.chapterLabel.textContent, 'Part 2');
});

test('no chapters + visible "In this video" button: label suppressed', () => {
  widths = ['118px'];
  buttons = [
    { display: 'none', disabled: true, cls: ['ytp-chapter-container-disabled'], text: '' },
    { display: '', disabled: false, cls: [], text: 'In this video' }
  ];
  rafCb(600);
  assert.equal(e.chapterFills.length, 1);
  assert.equal(e.chapterLabel.textContent, '');
  assert.equal(e.chapterLabel.classList.contains('yte-has-text'), false);
});

test('hidden or disabled buttons are skipped whatever their order', () => {
  widths = ['50px', '50px'];
  buttons = [
    { display: 'none', disabled: false, cls: [], text: 'In this video' },
    { display: '', disabled: false, cls: [], text: 'Real chapter' }
  ];
  rafCb(900);
  assert.equal(e.chapterLabel.textContent, 'Real chapter');
  buttons = [
    { display: '', disabled: true, cls: ['ytp-chapter-container-disabled'], text: 'In this video' },
    { display: '', disabled: false, cls: [], text: 'Another chapter' }
  ];
  rafCb(1200);
  assert.equal(e.chapterLabel.textContent, 'Another chapter');
});

test('long videos format as h:mm:ss', () => {
  widths = [];
  video.duration = 3661;
  video.currentTime = 3661;
  rafCb(1500);
  assert.equal(e.chapterFills.length, 1);
  assert.equal(fills()[0], 'scaleX(1)');
  assert.equal(e.timeLabel.textContent, '1:01:01 / 1:01:01');
});

const cornerOf = (label) => Object.keys(e.corners).find((k) => e.corners[k].children.includes(label));
const inCorner = (position) => e.corners[position].children.map((c) => c.className.replace('yte-label ', ''));

test('labels start in their default corners, quality before time', () => {
  assert.deepEqual(Object.keys(e.corners), ['top-left', 'top-right', 'bottom-left', 'bottom-right']);
  assert.deepEqual(inCorner('bottom-left'), ['yte-chapter-label']);
  assert.deepEqual(inCorner('bottom-right'), ['yte-quality-label', 'yte-time-label']);
  assert.deepEqual(e.qualityLabel.children.map((c) => c.className),
    ['yte-quality-badge', 'yte-quality-detail', 'yte-quality-better']);
  // No page bridge in this fake document: no quality, so the label stays hidden.
  assert.equal(e.qualityLabel.classList.contains('yte-has-text'), false);
});

test('labels move to the corners chosen in the settings, and share corners side by side', () => {
  const htmlAttrs = { 'data-yte-layout': 'top-right bottom-left bottom-left' };
  document.documentElement = { getAttribute: (k) => (k in htmlAttrs ? htmlAttrs[k] : null) };
  e.applyLayout();
  assert.equal(cornerOf(e.chapterLabel), 'top-right');
  // Time moved onto the side quality is on: they line up, in a fixed order.
  assert.deepEqual(inCorner('bottom-left'), ['yte-quality-label', 'yte-time-label']);
  assert.deepEqual(inCorner('bottom-right'), []);
  // All three in one corner: still one row, never stacked on each other.
  htmlAttrs['data-yte-layout'] = 'top-left top-left top-left';
  e.applyLayout();
  assert.deepEqual(inCorner('top-left'), ['yte-chapter-label', 'yte-quality-label', 'yte-time-label']);
  // Unknown values fall back to the defaults.
  htmlAttrs['data-yte-layout'] = 'middle';
  e.applyLayout();
  assert.deepEqual(inCorner('bottom-left'), ['yte-chapter-label']);
  assert.deepEqual(inCorner('bottom-right'), ['yte-quality-label', 'yte-time-label']);
  delete document.documentElement;
});

test('quality labels become familiar names', () => {
  const f = (label) => { const q = formatQuality(label); return q && `${q.badge}|${q.detail}`; };
  assert.equal(f('144p'), '|144p');
  assert.equal(f('480p'), '|480p');
  assert.equal(f('720p'), '|720p');
  assert.equal(f('720p60'), '|720p60', 'below 1080p, YouTube\'s own wording');
  assert.equal(f('720p60 HDR'), '|720p60 HDR');
  assert.equal(f('1080p'), 'HD|');
  assert.equal(f('1080p60'), 'HD|60fps');
  assert.equal(f('1080p Premium'), 'HD|');
  assert.equal(f('1440p'), 'QHD|');
  assert.equal(f('1440p60'), 'QHD|60fps');
  assert.equal(f('2160p'), '4K|');
  assert.equal(f('2160p60 HDR'), '4K|60fps HDR');
  assert.equal(f('4320p'), '8K|');
  assert.equal(f('1080p30'), 'HD|', 'ordinary frame rates are not shown');
  assert.equal(f('720p30'), '|720p');
  assert.equal(f('auto'), null);
  assert.equal(f(''), null);
});

test('auto-chosen quality is flagged, with the better quality it could play', () => {
  const d = (state) => { const q = describeQuality(state); return q && `${q.badge}|${q.auto}|${q.better}`; };
  assert.equal(d({ label: '1080p60', auto: true, best: '2160p60' }), 'HD|true|4K');
  assert.equal(d({ label: '720p60', auto: true, best: '1440p60' }), '|true|QHD');
  assert.equal(d({ label: '360p', auto: true, best: '720p60' }), '|true|720p', 'hint without the frame rate');
  assert.equal(d({ label: '2160p60', auto: true, best: '2160p60' }), '4K|true|', 'already the best: no hint');
  assert.equal(d({ label: '1080p60', auto: false, best: '2160p60' }), 'HD|false|', 'picked by hand: no hint');
  assert.equal(d({ label: 'auto', auto: true, best: '2160p' }), null);
  assert.equal(d(null), null);
});

test('the playing quality comes from the page bridge, and only real resolutions show', () => {
  const htmlAttrs = {};
  let asked = 0;
  let playerLabel = '1080p60';
  let auto = false;
  globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
  document.documentElement = {
    getAttribute: (k) => (k in htmlAttrs ? htmlAttrs[k] : null),
    setAttribute: (k, v) => { htmlAttrs[k] = v; }
  };
  // Stands in for inject.js answering in the page world.
  document.dispatchEvent = (ev) => {
    if (ev.type !== 'yte-quality-get') return;
    asked++;
    htmlAttrs['data-yte-quality'] = JSON.stringify({ label: playerLabel, auto, best: '2160p60' });
  };
  const shown = () => (e.qualityLabel.classList.contains('yte-has-text')
    ? [e.qualityBadge.textContent, e.qualityDetail.textContent] : null);
  rafCb(1800);
  assert.deepEqual(shown(), ['HD', '60fps']);
  assert.equal(asked, 1);
  assert.equal(e.qualityLabel.classList.contains('yte-quality-auto'), false, 'picked by hand: bold');
  assert.equal(e.qualityBetter.textContent, '');
  auto = true;
  rafCb(2050);
  assert.equal(e.qualityLabel.classList.contains('yte-quality-auto'), true, 'auto: not bold');
  assert.equal(e.qualityBetter.textContent, '↑4K');
  auto = false;
  playerLabel = 'auto';
  rafCb(2300);
  assert.equal(shown(), null, 'placeholders are never shown');
  playerLabel = '720p';
  htmlAttrs['data-yte-hide-quality'] = '';
  rafCb(2550);
  assert.equal(shown(), null, 'setting off');
  assert.equal(asked, 3, 'the player is not asked while the setting is off');
  delete htmlAttrs['data-yte-hide-quality'];
  rafCb(2800);
  assert.deepEqual(shown(), ['', '720p']);
  // A malformed value from the page hides the part instead of throwing.
  document.dispatchEvent = () => { htmlAttrs['data-yte-quality'] = '{broken'; };
  rafCb(3050);
  assert.equal(shown(), null);
  delete document.documentElement;
  delete document.dispatchEvent;
});

test('a stream that is live now shows how long it has been on, and the bar spans the rewindable part', () => {
  const htmlAttrs = {};
  let state = { offset: 500, start: 500, end: 1600, atEdge: true };
  globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
  document.documentElement = { getAttribute: (k) => (k in htmlAttrs ? htmlAttrs[k] : null), setAttribute: (k, v) => { htmlAttrs[k] = v; } };
  document.dispatchEvent = (ev) => {
    if (ev.type !== 'yte-live-get') return;
    if (state) htmlAttrs['data-yte-live'] = JSON.stringify(state);
    else delete htmlAttrs['data-yte-live'];
  };
  const saved = video.currentTime;
  const cls = (c) => e.timeLabel.classList.contains(c);
  // At the live edge: the player clock reads 1600 s since the broadcast began.
  video.currentTime = 1100;
  e.updateLive(); e.updateTimeText(); e.updateProgress();
  assert.equal(e.timeLabel.textContent, '26:40');
  assert.ok(cls('yte-live') && !cls('yte-live-behind'));
  assert.ok(e.chapterFills.every((s) => s.fill.style.transform === 'scaleX(1)'));
  // Rewound to the middle of the window.
  state = { ...state, atEdge: false };
  video.currentTime = 550;
  e.updateLive(); e.updateTimeText(); e.updateProgress();
  assert.equal(e.timeLabel.textContent, '17:30 / 26:40');
  assert.ok(cls('yte-live-behind'));
  assert.equal(e.chapterFills[0].fill.style.transform, 'scaleX(0.5)');
  // A click three quarters along lands three quarters through the window.
  e.handleSeek({ clientX: 75, stopPropagation() {} });
  assert.equal(video.currentTime, 500 + 0.75 * 1100 - 500);
  // Once the stream is no longer live, it is an ordinary video again.
  state = null;
  e.updateLive(); e.updateTimeText();
  assert.equal(e.live, null);
  assert.ok(e.timeLabel.textContent.startsWith('13:45 / '), e.timeLabel.textContent);
  assert.ok(!cls('yte-live') && !cls('yte-live-behind'));
  video.currentTime = saved;
  delete document.documentElement;
  delete document.dispatchEvent;
});

test('a live stream past a day shows days', () => {
  assert.equal(e.formatLiveTime(3600 * 5 + 7), '5:00:07');
  assert.equal(e.formatLiveTime(86400 * 37 + 2 * 3600 + 9 * 60 + 8), '37d 2:09:08');
  assert.equal(e.formatLiveTime(86400 + 65), '1d 0:01:05');
});

test('a click on the overlay seeks without reaching the player', () => {
  let propagated = true;
  e.handleSeek({ clientX: 25, stopPropagation: () => { propagated = false; } });
  assert.equal(propagated, false);
  assert.ok(Math.abs(video.currentTime - 3661 * 0.25) < 1e-9);
});

test('cleanup stops the loop and removes the overlay', () => {
  e.cleanup();
  assert.equal(e.running, false);
  assert.equal(e.overlay, null);
  assert.equal(player.children.length, 0);
});
