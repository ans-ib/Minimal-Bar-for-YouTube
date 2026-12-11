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
import { fakeChromeStorage } from './helpers/fakeDom.js';

globalThis.chrome = fakeChromeStorage();
const cssVars = {};
const htmlAttrs = {};
globalThis.document = {
  documentElement: {
    style: { setProperty: (k, v) => { cssVars[k] = v; } },
    setAttribute: (k, v) => { htmlAttrs[k] = v; },
    removeAttribute: (k) => { delete htmlAttrs[k]; }
  }
};
const BASE = { scrollVolume: true, volumeStep: 5, barHeight: 3, labelFontSize: 12, labelBgOpacity: 72, showChapter: true, showQuality: true, showTime: true,
  chapterPosition: 'bottom-left', qualityPosition: 'bottom-right', timePosition: 'bottom-right' };

const { YteSettings } = await import('../src/common/settings.js');

test('normalize(null) returns the defaults', () => {
  assert.deepEqual(YteSettings.normalize(null), YteSettings.DEFAULTS);
});

test('normalize clamps and rounds numeric settings', () => {
  assert.deepEqual(
    YteSettings.normalize({ barHeight: 99, labelFontSize: 3.6, scrollVolume: false, volumeStep: 2.4 }),
    { ...BASE, scrollVolume: false, volumeStep: 2, barHeight: 12, labelFontSize: 10 }
  );
});

test('label background stays within 0 to 100 and 0 is allowed', () => {
  assert.equal(YteSettings.DEFAULTS.labelBgOpacity, 72);
  assert.equal(YteSettings.normalize({ labelBgOpacity: 0 }).labelBgOpacity, 0);
  assert.equal(YteSettings.normalize({ labelBgOpacity: -5 }).labelBgOpacity, 0);
  assert.equal(YteSettings.normalize({ labelBgOpacity: 250 }).labelBgOpacity, 100);
});

test('live previews keep in-between values but still clamp', () => {
  const live = YteSettings.normalize({ barHeight: 3.4, labelBgOpacity: 150 }, { round: false });
  assert.equal(live.barHeight, 3.4);
  assert.equal(live.labelBgOpacity, 100);
  assert.equal(YteSettings.normalize({ barHeight: 3.4 }).barHeight, 3, 'saved values are whole');
});

test('each label can go in any corner; anything else keeps the default', () => {
  const s = YteSettings.normalize({ chapterPosition: 'top-right', qualityPosition: 'top-left', timePosition: 'middle' });
  assert.equal(s.chapterPosition, 'top-right');
  assert.equal(s.qualityPosition, 'top-left');
  assert.equal(s.timePosition, 'bottom-right');
});

test('the old "swap sides" switch carries over until corners are chosen', () => {
  const swapped = YteSettings.normalize({ swapLabels: true });
  assert.deepEqual([swapped.chapterPosition, swapped.qualityPosition, swapped.timePosition],
    ['bottom-right', 'bottom-left', 'bottom-left']);
  assert.equal('swapLabels' in swapped, false);
  const chosen = YteSettings.normalize({ swapLabels: true, timePosition: 'top-left' });
  assert.deepEqual([chosen.chapterPosition, chosen.qualityPosition, chosen.timePosition],
    ['bottom-left', 'bottom-right', 'top-left'], 'once corners are saved, the old switch is ignored');
});

test('the volume step defaults to 5 and stays within 1 to 20', () => {
  assert.equal(YteSettings.DEFAULTS.volumeStep, 5);
  assert.equal(YteSettings.normalize({ volumeStep: 0 }).volumeStep, 1);
  assert.equal(YteSettings.normalize({ volumeStep: 500 }).volumeStep, 20);
  assert.equal(YteSettings.normalize({ volumeStep: 'loud' }).volumeStep, 5);
});

test('settings saved by an older version still load, new keys take defaults', () => {
  assert.deepEqual(
    YteSettings.normalize({ scrollVolume: true, barHeight: 4, labelFontSize: 14 }),
    { ...BASE, barHeight: 4, labelFontSize: 14 }
  );
});

test('normalize ignores garbage values', () => {
  assert.deepEqual(YteSettings.normalize({ barHeight: 'x', scrollVolume: 'no' }), YteSettings.DEFAULTS);
});

test('load with empty storage returns the defaults', async () => {
  assert.deepEqual(await YteSettings.load(), YteSettings.DEFAULTS);
});

test('save merges partial updates', async () => {
  await YteSettings.save({ barHeight: 6 });
  await YteSettings.save({ scrollVolume: false });
  await YteSettings.save({ volumeStep: 10 });
  assert.deepEqual(await YteSettings.load(), { ...BASE, scrollVolume: false, volumeStep: 10, barHeight: 6 });
});

test('applyToDocument writes the CSS variables and the label layout', async () => {
  YteSettings.applyToDocument(await YteSettings.load());
  assert.equal(cssVars['--yte-bar-height'], '6px');
  assert.equal(cssVars['--yte-label-font-size'], '12px');
  assert.equal(cssVars['--yte-label-bg-opacity'], '0.72');
  assert.equal(htmlAttrs['data-yte-layout'], 'bottom-left bottom-right bottom-right');
  YteSettings.applyToDocument(YteSettings.normalize({ labelBgOpacity: 0, qualityPosition: 'top-left' }));
  assert.equal(cssVars['--yte-label-bg-opacity'], '0');
  assert.equal(htmlAttrs['data-yte-layout'], 'bottom-left top-left bottom-right');
});

test('video quality shows by default and can be turned off', () => {
  assert.equal(YteSettings.DEFAULTS.showQuality, true);
  YteSettings.applyToDocument(YteSettings.normalize({ showQuality: false }));
  assert.equal('data-yte-hide-quality' in htmlAttrs, true);
  YteSettings.applyToDocument(YteSettings.normalize({ showQuality: true }));
  assert.equal('data-yte-hide-quality' in htmlAttrs, false);
  assert.equal(YteSettings.normalize({ showQuality: 'off' }).showQuality, true);
});

test('the chapter and time labels can be turned off too', () => {
  assert.equal(YteSettings.DEFAULTS.showChapter, true);
  assert.equal(YteSettings.DEFAULTS.showTime, true);
  assert.equal(YteSettings.showKey('chapter'), 'showChapter');
  YteSettings.applyToDocument(YteSettings.normalize({ showChapter: false, showTime: false }));
  assert.equal('data-yte-hide-chapter' in htmlAttrs, true);
  assert.equal('data-yte-hide-time' in htmlAttrs, true);
  assert.equal('data-yte-hide-quality' in htmlAttrs, false);
  YteSettings.applyToDocument(YteSettings.normalize({}));
  assert.equal('data-yte-hide-chapter' in htmlAttrs, false);
  assert.equal('data-yte-hide-time' in htmlAttrs, false);
});
