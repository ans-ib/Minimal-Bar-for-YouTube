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
 * Settings shared by the content scripts and the popup / options page.
 *
 * Stored in storage.sync so they persist across sessions and follow the
 * user's browser profile. Every read passes through normalize(), so the rest
 * of the code can trust the shape and ranges.
 */

/** Firefox exposes promise-based APIs on `browser`; Chromium on `chrome`. */
function storageApi() {
  if (typeof browser !== 'undefined' && browser.storage && browser.storage.sync) return browser.storage;
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) return chrome.storage;
  return null;
}

export const YteSettings = {
  DEFAULTS: Object.freeze({
    scrollVolume: true,   // mouse wheel over the video changes volume
    volumeStep: 5,        // percent the volume moves per wheel notch
    barHeight: 3,         // px, thickness of the minimal progress bar
    labelFontSize: 12,    // px, chapter / time label text size
    labelBgOpacity: 72,   // percent, darkness of the box behind the labels
    swapLabels: false,    // time on the left, chapter name on the right
    showQuality: true     // playing quality ("1080p60") in front of the time
  }),

  LIMITS: Object.freeze({
    volumeStep: [1, 20],
    barHeight: [1, 12],
    labelFontSize: [10, 24],
    labelBgOpacity: [0, 100]
  }),

  /** Boolean settings; anything that isn't a real boolean keeps the default. */
  SWITCHES: Object.freeze(['scrollVolume', 'swapLabels', 'showQuality']),

  /**
   * @returns {{scrollVolume: boolean, volumeStep: number, barHeight: number,
   *   labelFontSize: number, labelBgOpacity: number, swapLabels: boolean,
   *   showQuality: boolean}}
   */
  normalize(raw, { round = true } = {}) {
    const out = Object.assign({}, this.DEFAULTS);
    if (!raw || typeof raw !== 'object') return out;
    for (const key of this.SWITCHES) {
      if (typeof raw[key] === 'boolean') out[key] = raw[key];
    }
    for (const key of Object.keys(this.LIMITS)) {
      const n = Number(raw[key]);
      if (Number.isFinite(n)) {
        const [lo, hi] = this.LIMITS[key];
        out[key] = Math.min(hi, Math.max(lo, round ? Math.round(n) : n));
      }
    }
    return out;
  },

  hasStorage() {
    return storageApi() !== null;
  },

  async load() {
    const storage = storageApi();
    if (!storage) return this.normalize(null);
    try {
      return this.normalize(await storage.sync.get(this.DEFAULTS));
    } catch (e) {
      return this.normalize(null);
    }
  },

  /** Merge a partial update into the stored settings. */
  async save(partial) {
    const storage = storageApi();
    if (!storage) throw new Error('storage API is unavailable');
    const current = await this.load();
    await storage.sync.set(this.normalize(Object.assign({}, current, partial)));
  },

  /** Call back with the full, normalized settings whenever they change. */
  onChange(callback) {
    const storage = storageApi();
    if (!storage || !storage.onChanged) return;
    storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      this.load().then(callback);
    });
  },

  /** storage.local key that carries unsaved appearance values while a slider is dragged. */
  LIVE_KEY: 'yteLivePreview',

  /**
   * Broadcast in-progress appearance values to open YouTube tabs while a
   * slider is being dragged. Uses storage.local, which has no per-minute
   * write quota (storage.sync allows about 120 writes a minute, so the
   * synced save still happens once, on release).
   */
  async preview(settings) {
    const storage = storageApi();
    if (!storage || !storage.local) return;
    // Not rounded: a drag passes through in-between values so it looks smooth.
    await storage.local.set({ [this.LIVE_KEY]: this.normalize(settings, { round: false }) });
  },

  /** Call back with normalized values whenever the popup broadcasts a live preview. */
  onLivePreview(callback) {
    const storage = storageApi();
    if (!storage || !storage.onChanged) return;
    storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[this.LIVE_KEY]) return;
      const value = changes[this.LIVE_KEY].newValue;
      if (value) callback(this.normalize(value, { round: false }));
    });
  },

  /** Push appearance settings into the CSS variables and attribute read by content.css. */
  applyToDocument(settings) {
    const html = document.documentElement;
    html.style.setProperty('--yte-bar-height', settings.barHeight + 'px');
    html.style.setProperty('--yte-label-font-size', settings.labelFontSize + 'px');
    html.style.setProperty('--yte-label-bg-opacity', String(settings.labelBgOpacity / 100));
    if (settings.swapLabels) html.setAttribute('data-yte-swap-labels', '');
    else html.removeAttribute('data-yte-swap-labels');
    if (settings.showQuality) html.removeAttribute('data-yte-hide-quality');
    else html.setAttribute('data-yte-hide-quality', '');
  }
};
