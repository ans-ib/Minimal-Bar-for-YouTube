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
import { YteSettings } from '../common/settings.js';

/**
 * NativeControlsEnhancer
 *
 * Renders an independent overlay inside the player: a slim segmented progress
 * bar (one segment per chapter) and chapter, quality and time labels, each in
 * the corner of the player chosen in the settings. The overlay
 * is fade-toggled purely by CSS keyed off YouTube's own `.ytp-autohide` class,
 * so YouTube's chrome is never touched and no layout reflow is forced when the
 * controls hide or show.
 *
 * Per-frame work is kept minimal: only the fill transforms are written on each
 * animation frame, and only when they change. DOM queries for chapter layout
 * and label text run on the slower DOM_POLL_MS cadence.
 */
/**
 * Turns YouTube's quality label into what the overlay shows: a familiar name
 * for 1080p and up (shown in bold), plus the frame rate and HDR when they
 * apply. Lower qualities keep YouTube's own wording.
 *
 *   "480p"         -> 480p
 *   "720p60"       -> 720p60
 *   "1080p60"      -> HD  60fps
 *   "1440p"        -> QHD
 *   "2160p60 HDR"  -> 4K  60fps HDR
 *   "4320p"        -> 8K
 *
 * @param {string} label YouTube's label, e.g. from getPlaybackQualityLabel()
 * @returns {{badge: string, detail: string} | null} null if it isn't a resolution
 */
export function formatQuality(label) {
  const match = /^(\d{3,4})p(\d{2,3})?(.*)$/.exec(String(label || '').trim());
  if (!match) return null;
  const height = Number(match[1]);
  const fps = Number(match[2] || 0);
  const hdr = /\bHDR\b/i.test(match[3]);
  const badge = height >= 4320 ? '8K'
    : height >= 2160 ? '4K'
      : height >= 1440 ? 'QHD'
        : height >= 1080 ? 'HD'
          : '';
  // 24/25/30 are the norm, so only higher frame rates are worth showing.
  const highFps = fps > 30 ? fps : 0;
  const detail = [
    badge ? (highFps ? highFps + 'fps' : '') : height + 'p' + (highFps || ''),
    hdr ? 'HDR' : ''
  ].filter(Boolean).join(' ');
  return { badge, detail };
}

/**
 * What the quality part shows, from the state the page bridge publishes.
 * When Auto chose the quality it is marked `auto` (shown not bold), and if a
 * higher quality is available, `better` names it for a dim "↑4K" hint
 * (just the name or resolution, without the frame rate).
 *
 * @param {{label?: string, auto?: boolean, best?: string} | null} state
 * @returns {{badge: string, detail: string, auto: boolean, better: string} | null}
 */
export function describeQuality(state) {
  const quality = state && formatQuality(state.label);
  if (!quality) return null;
  const auto = !!state.auto;
  let better = '';
  if (auto && parseInt(state.best, 10) > parseInt(state.label, 10)) {
    const best = formatQuality(state.best);
    if (best) better = best.badge || parseInt(state.best, 10) + 'p';
  }
  return { badge: quality.badge, detail: quality.detail, auto, better };
}

export class NativeControlsEnhancer {
  static DOM_POLL_MS = 250;

  constructor(video, player) {
    this.video = video;
    this.player = player;
    this.overlay = null;
    this.chapterLabel = null;
    this.timeLabel = null;
    this.chapterFills = [];
    this.lastChapterSignature = '';
    this.lastChapterText = '';
    this.lastTimeText = '';
    this.lastQualityText = '';
    this.lastLiveText = null;
    // Set while the video is a stream that is live right now (see updateLive).
    this.live = null;
    this.lastLayout = null;
    this.corners = {};
    this.qualityLabel = null;
    this.qualityBadge = null;
    this.qualityDetail = null;
    this.qualityBetter = null;
    this.lastDomPoll = -Infinity;
    this.running = false;
    this.rafId = 0;
    this.frame = this.frame.bind(this);
    this.handleSeek = this.handleSeek.bind(this);
  }

  init() {
    if (!this.video || !this.player) {
      console.error('NativeControlsEnhancer: video or player not found');
      return;
    }
    this.createElements();
    this.running = true;
    this.rafId = requestAnimationFrame(this.frame);
  }

  createElements() {
    this.overlay = document.createElement('div');
    this.overlay.className = 'yte-progress-overlay';
    this.overlay.addEventListener('click', this.handleSeek);
    this.player.appendChild(this.overlay);

    // One row per corner. Labels are placed into the corner chosen in the
    // settings; labels sharing a corner line up side by side, so they can
    // never overlap, and each corner is capped at half the player's width
    // (content.css) so left and right corners can't collide either.
    this.corners = {};
    for (const position of YteSettings.POSITIONS) {
      const corner = document.createElement('div');
      corner.className = 'yte-corner yte-corner-' + position;
      this.player.appendChild(corner);
      this.corners[position] = corner;
    }

    this.chapterLabel = document.createElement('div');
    this.chapterLabel.className = 'yte-label yte-chapter-label';

    this.qualityLabel = document.createElement('div');
    this.qualityLabel.className = 'yte-label yte-quality-label';
    this.qualityBadge = document.createElement('span');
    this.qualityBadge.className = 'yte-quality-badge';
    this.qualityDetail = document.createElement('span');
    this.qualityDetail.className = 'yte-quality-detail';
    this.qualityBetter = document.createElement('span');
    this.qualityBetter.className = 'yte-quality-better';
    this.qualityLabel.appendChild(this.qualityBadge);
    this.qualityLabel.appendChild(this.qualityDetail);
    this.qualityLabel.appendChild(this.qualityBetter);

    this.timeLabel = document.createElement('div');
    this.timeLabel.className = 'yte-label yte-time-label';

    this.applyLayout();
  }

  /**
   * Puts each label into its corner, as set by the "Label positions"
   * settings (the data-yte-layout attribute written by YteSettings). Labels
   * are appended in a fixed order (chapter, quality, time), so a shared
   * corner always reads the same way. Runs only when the layout changes.
   */
  applyLayout() {
    const html = document.documentElement;
    const raw = (html && typeof html.getAttribute === 'function' && html.getAttribute('data-yte-layout')) || '';
    if (raw === this.lastLayout) return;
    this.lastLayout = raw;
    const chosen = raw.split(' ');
    const labels = { chapter: this.chapterLabel, quality: this.qualityLabel, time: this.timeLabel };
    YteSettings.LABELS.forEach((name, i) => {
      const position = YteSettings.POSITIONS.includes(chosen[i])
        ? chosen[i]
        : YteSettings.DEFAULTS[name + 'Position'];
      this.corners[position].appendChild(labels[name]);
    });
  }

  frame(now) {
    if (!this.running) return;
    if (now - this.lastDomPoll >= NativeControlsEnhancer.DOM_POLL_MS) {
      this.lastDomPoll = now;
      this.applyLayout();
      this.updateLive();
      this.rebuildChaptersIfNeeded();
      this.updateChapterText();
      this.updateTimeText();
      this.updateQualityText();
      this.updateBuffered();
    }
    this.updateProgress();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /**
   * Build the overlay's segmented structure to mirror YouTube's chapter layout.
   * Rebuilds only when the chapter signature (duration + widths) changes.
   * Falls back to a single continuous segment when there are no chapters.
   */
  rebuildChaptersIfNeeded() {
    const duration = this.video.duration;
    const progressBar = this.player.querySelector('.ytp-progress-bar');
    const containers = progressBar
      ? progressBar.querySelectorAll('.ytp-chapter-hover-container')
      : [];
    const widths = Array.from(containers, (c) => parseFloat(c.style.width) || 0);
    const totalWidth = widths.reduce((a, b) => a + b, 0);
    const signature = `${isFinite(duration) ? duration.toFixed(2) : '0'}|${widths.join(',')}`;
    if (signature === this.lastChapterSignature) return;
    this.lastChapterSignature = signature;

    this.overlay.textContent = '';
    this.chapterFills = [];

    if (totalWidth <= 0 || !isFinite(duration) || duration <= 0) {
      const segment = this.makeSegment(1);
      this.overlay.appendChild(segment.el);
      this.chapterFills.push({
        start: 0,
        duration: isFinite(duration) ? duration : 0,
        fill: segment.fill,
        buffer: segment.buffer,
        last: -1,
        lastBuffer: -1
      });
      this.updateBuffered();
      return;
    }

    let cumulative = 0;
    for (const w of widths) {
      if (w <= 0) continue;
      const chapterDuration = (w / totalWidth) * duration;
      const segment = this.makeSegment(w);
      this.overlay.appendChild(segment.el);
      this.chapterFills.push({
        start: cumulative, duration: chapterDuration,
        fill: segment.fill, buffer: segment.buffer, last: -1, lastBuffer: -1
      });
      cumulative += chapterDuration;
    }
    this.updateBuffered();
  }

  makeSegment(flexGrow) {
    const el = document.createElement('div');
    el.className = 'yte-progress-segment';
    el.style.flexGrow = String(flexGrow);
    // The loaded-ahead part (YouTube's grey "buffered" layer) sits under the red fill.
    const buffer = document.createElement('div');
    buffer.className = 'yte-progress-buffer';
    const fill = document.createElement('div');
    fill.className = 'yte-progress-fill';
    el.appendChild(buffer);
    el.appendChild(fill);
    return { el, buffer, fill };
  }

  /**
   * How far the video is loaded from the current position: the end of the
   * buffered range that holds the playhead, as YouTube's own bar shows it.
   * Ranges elsewhere (e.g. left over from before a seek) are not counted.
   */
  bufferedEnd() {
    const t = this.video.currentTime;
    const ranges = this.video.buffered;
    if (!ranges || !ranges.length) return t;
    for (let i = 0; i < ranges.length; i++) {
      // A small tolerance: right after a seek the playhead can sit a hair
      // before the start of the range being loaded.
      if (ranges.start(i) <= t + 0.5 && ranges.end(i) >= t) return Math.max(t, ranges.end(i));
    }
    return t;
  }

  /** Grows the grey loaded layer per segment. Runs on the 250ms poll. */
  updateBuffered() {
    const end = this.bufferedEnd();
    if (this.live) {
      const p = this.liveRatio(end);
      for (const seg of this.chapterFills) {
        if (p !== seg.lastBuffer) {
          seg.lastBuffer = p;
          seg.buffer.style.transform = `scaleX(${p})`;
        }
      }
      return;
    }
    for (const seg of this.chapterFills) {
      let p;
      if (seg.duration <= 0) p = 0;
      else if (end >= seg.start + seg.duration) p = 1;
      else if (end <= seg.start) p = 0;
      else p = (end - seg.start) / seg.duration;
      if (p !== seg.lastBuffer) {
        seg.lastBuffer = p;
        seg.buffer.style.transform = `scaleX(${p})`;
      }
    }
  }

  updateProgress() {
    const t = this.video.currentTime;
    if (this.live) {
      // A live stream fills the bar across the part you can rewind to; at
      // the live edge it is full, as on YouTube's own bar.
      const p = this.liveRatio(t);
      for (const seg of this.chapterFills) {
        if (p !== seg.last) {
          seg.last = p;
          seg.fill.style.transform = `scaleX(${p})`;
        }
      }
      return;
    }
    for (const seg of this.chapterFills) {
      let p;
      if (seg.duration <= 0) p = 0;
      else if (t >= seg.start + seg.duration) p = 1;
      else if (t <= seg.start) p = 0;
      else p = (t - seg.start) / seg.duration;
      if (p !== seg.last) {
        seg.last = p;
        seg.fill.style.transform = `scaleX(${p})`;
      }
    }
  }

  /**
   * YouTube renders two chapter buttons: one for creator chapters and one for
   * key moments / the "In this video" panel, hiding whichever doesn't apply
   * with an inline display:none. Only a visible, enabled button holds a real
   * chapter name, and only when the bar is actually split into chapters.
   */
  readChapterTitle() {
    if (this.chapterFills.length <= 1) return '';
    const contents = this.player.querySelectorAll('.ytp-chapter-container .ytp-chapter-title-content');
    for (const el of contents) {
      const container = el.closest('.ytp-chapter-container');
      if (container && container.style.display === 'none') continue;
      const button = el.closest('.ytp-chapter-title');
      if (button && (button.disabled || button.classList.contains('ytp-chapter-container-disabled'))) continue;
      const text = el.textContent.trim();
      if (text) return text;
    }
    return '';
  }

  updateChapterText() {
    const text = this.readChapterTitle();
    if (text !== this.lastChapterText) {
      this.lastChapterText = text;
      this.chapterLabel.textContent = text;
      this.chapterLabel.classList.toggle('yte-has-text', !!text);
    }
  }

  /**
   * Reads the live state from the page bridge (inject.js): on a stream that
   * is live right now, the rewindable window in the player's clock, which
   * counts from the start of the broadcast. Anything else, including the
   * recording of a past stream, is an ordinary video.
   */
  updateLive() {
    const html = document.documentElement;
    let raw = '';
    if (html && typeof document.dispatchEvent === 'function') {
      document.dispatchEvent(new CustomEvent('yte-live-get'));
      raw = html.getAttribute('data-yte-live') || '';
    }
    let live = null;
    try {
      const s = raw ? JSON.parse(raw) : null;
      if (s && [s.offset, s.start, s.end].every(Number.isFinite)) live = s;
    } catch (e) {
      live = null;
    }
    this.live = live;
  }

  /** Where a video time falls on a live stream's bar, 0 to 1. */
  liveRatio(videoTime) {
    const { offset, start, end } = this.live;
    // The edge keeps moving between polls; the playhead can be past the last reading.
    const edge = Math.max(end, this.video.currentTime + offset);
    if (edge <= start) return 1;
    return Math.min(1, Math.max(0, (videoTime + offset - start) / (edge - start)));
  }

  /**
   * On a live stream: how long it has been broadcasting, at the playhead. At
   * the live edge that is the running time with a red dot; when rewound it is
   * "position / live", with the dot greyed like YouTube's live badge.
   */
  updateLiveTimeText() {
    const { offset, end, atEdge } = this.live;
    const position = this.video.currentTime + offset;
    const edge = Math.max(end, position);
    const behind = !atEdge && edge - position > 3;
    const text = behind
      ? `${this.formatLiveTime(position)} / ${this.formatLiveTime(edge)}`
      : this.formatLiveTime(position);
    const key = (behind ? 'b' : 'e') + text;
    if (key === this.lastLiveText) return;
    this.lastLiveText = key;
    this.lastTimeText = '';
    this.timeLabel.textContent = text;
    this.timeLabel.classList.add('yte-live');
    this.timeLabel.classList.toggle('yte-live-behind', behind);
    this.timeLabel.classList.toggle('yte-has-text', !!text);
  }

  updateTimeText() {
    if (this.live) {
      this.updateLiveTimeText();
      return;
    }
    if (this.lastLiveText !== null) {
      this.lastLiveText = null;
      this.timeLabel.classList.remove('yte-live');
      this.timeLabel.classList.remove('yte-live-behind');
    }
    const current = this.formatTime(this.video.currentTime);
    const total = this.formatTime(this.video.duration);
    const text = total ? `${current} / ${total}` : current;
    if (text !== this.lastTimeText) {
      this.lastTimeText = text;
      this.timeLabel.textContent = text;
      this.timeLabel.classList.toggle('yte-has-text', !!text);
    }
  }

  /**
   * The quality state the page bridge publishes, as raw JSON
   * ({label, auto, best}). Empty when the setting is off or the bridge is
   * unavailable.
   */
  readQuality() {
    const html = document.documentElement;
    if (!html || typeof document.dispatchEvent !== 'function') return '';
    if (html.getAttribute('data-yte-hide-quality') !== null) return '';
    document.dispatchEvent(new CustomEvent('yte-quality-get'));
    return html.getAttribute('data-yte-quality') || '';
  }

  updateQualityText() {
    const raw = this.readQuality();
    if (raw === this.lastQualityText) return;
    this.lastQualityText = raw;
    let state = null;
    try {
      state = raw ? JSON.parse(raw) : null;
    } catch (e) {
      state = null;
    }
    // Only real resolutions; never "auto" or a placeholder.
    const quality = describeQuality(state);
    this.qualityBadge.textContent = quality ? quality.badge : '';
    this.qualityDetail.textContent = quality ? quality.detail : '';
    this.qualityBetter.textContent = quality && quality.better ? '↑' + quality.better : '';
    // Auto-chosen quality is shown not bold (content.css).
    this.qualityLabel.classList.toggle('yte-quality-auto', !!(quality && quality.auto));
    // Without a quality the label is hidden and takes no room in its corner.
    this.qualityLabel.classList.toggle('yte-has-text', !!quality);
  }

  /** Like formatTime, but a 24/7 stream reads "37d 2:09:08" rather than "890:09:08". */
  formatLiveTime(seconds) {
    const days = Math.floor(seconds / 86400);
    if (!isFinite(seconds) || days < 1) return this.formatTime(seconds);
    const rest = this.formatTime(seconds - days * 86400);
    return `${days}d ${rest.length <= 5 ? '0:' + rest.padStart(5, '0') : rest}`;
  }

  formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) return '';
    const total = Math.floor(seconds);
    const s = total % 60;
    const m = Math.floor(total / 60) % 60;
    const h = Math.floor(total / 3600);
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  handleSeek(event) {
    // Don't let the click reach the player, where it would toggle play/pause.
    event.stopPropagation();
    if (this.live) {
      const rect = this.overlay.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const { offset, start, end } = this.live;
      const edge = Math.max(end, this.video.currentTime + offset);
      this.video.currentTime = start + ratio * (edge - start) - offset;
      return;
    }
    const duration = this.video.duration;
    if (!isFinite(duration) || duration <= 0) return;
    const rect = this.overlay.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    this.video.currentTime = ratio * duration;
  }

  cleanup() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.overlay) {
      this.overlay.removeEventListener('click', this.handleSeek);
      this.overlay.remove();
    }
    // The labels live inside the corners, so removing the corners removes them.
    for (const corner of Object.values(this.corners)) corner.remove();
    this.corners = {};
    this.overlay = null;
    this.chapterLabel = null;
    this.qualityLabel = null;
    this.timeLabel = null;
    this.qualityBadge = null;
    this.qualityDetail = null;
    this.qualityBetter = null;
    this.lastLayout = null;
    this.live = null;
    this.lastLiveText = null;
    this.chapterFills = [];
  }
}
