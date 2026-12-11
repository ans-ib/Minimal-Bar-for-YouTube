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
 * ScrollVolumeControl - mouse wheel over the player adjusts the volume.
 * Scroll up = louder, scroll down = quieter, with a small on-screen indicator.
 *
 * Volume is read and written through YouTube's own player API (via the
 * MAIN-world bridge in inject.js) so the native slider and mute state stay
 * in sync.
 */
export class ScrollVolumeControl {
  /** Percent per wheel notch when no setting is supplied. */
  static DEFAULT_STEP = 5;
  /**
   * A delta at or above this is treated as one mouse-wheel notch. Smaller
   * deltas (trackpads, some mice on macOS) are accumulated so a swipe moves
   * the volume smoothly instead of slamming it to 0 or 100.
   */
  static WHEEL_THRESHOLD = 40;
  static FEEDBACK_MS = 1000;

  static ICON_PATHS = {
    muted: [
      'M3,9V15H7L12,20V4L7,9H3M16.5,12C16.5,10.23 15.5,8.71 14,7.97V10.18L16.45,12.63C16.5,12.43 16.5,12.21 16.5,12M19,12C19,12.94 18.8,13.82 18.46,14.64L19.97,16.15C20.62,14.91 21,13.5 21,12C21,7.72 18,4.14 14,3.23V5.29C16.89,6.15 19,8.83 19,12M16.5,12C16.5,10.23 15.5,8.71 14,7.97V12.18L16.45,14.63C16.5,14.43 16.5,14.21 16.5,12Z',
      'M4,4L20,20'
    ],
    low: ['M3,9V15H7L12,20V4L7,9H3M14,11H16.5V13H14V11Z'],
    medium: ['M3,9V15H7L12,20V4L7,9H3M16.5,12C16.5,10.23 15.5,8.71 14,7.97V16.03C15.5,15.29 16.5,13.77 16.5,12Z'],
    high: ['M3,9V15H7L12,20V4L7,9H3M16.5,12C16.5,10.23 15.5,8.71 14,7.97V16.03C15.5,15.29 16.5,13.77 16.5,12M19,12C19,15.17 16.89,17.85 14,18.71V20.77C17.97,19.86 21,16.28 21,12C21,7.72 17.97,4.14 14,3.23V5.29C16.89,6.15 19,8.83 19,12Z']
  };

  /**
   * @param {HTMLVideoElement} video
   * @param {HTMLElement} player
   * @param {number} [step] percent per wheel notch (the "volume step" setting)
   */
  constructor(video, player, step) {
    this.video = video;
    this.player = player;
    this.step = ScrollVolumeControl.DEFAULT_STEP;
    this.setStep(step);
    this.feedbackElement = null;
    this.feedbackTimeout = 0;
    this.wheelAccumulator = 0;
    this.fill = null;
    this.icons = {};
    this.textEl = null;
    this.handleWheel = this.handleWheel.bind(this);
    this.handleBridgeWheel = this.handleBridgeWheel.bind(this);
  }

  /** Changes the percent moved per wheel notch; takes effect on the next scroll. */
  setStep(step) {
    const n = Number(step);
    if (Number.isFinite(n) && n >= 1) this.step = Math.min(100, Math.round(n));
  }

  /**
   * Current player state via the bridge, falling back to the <video> element.
   * @returns {{volume: number, muted: boolean}} volume is 0-100
   */
  getVolumeState() {
    document.dispatchEvent(new CustomEvent('yte-volume-get'));
    try {
      const raw = document.documentElement.getAttribute('data-yte-volume');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.volume === 'number' && isFinite(parsed.volume)) {
          return { volume: Math.round(parsed.volume), muted: !!parsed.muted };
        }
      }
    } catch (e) {
      /* fall through to the element */
    }
    return { volume: Math.round(this.video.volume * 100), muted: this.video.muted };
  }

  /**
   * @param {number} volume 0-100
   * The value travels through a DOM attribute rather than CustomEvent.detail:
   * DOM state is shared between the isolated and page worlds in every
   * browser, whereas detail objects are not readable across worlds in Firefox.
   */
  setVolume(volume) {
    volume = Math.max(0, Math.min(100, Math.round(volume)));
    document.documentElement.setAttribute('data-yte-set-volume', String(volume));
    document.dispatchEvent(new CustomEvent('yte-volume-set'));
  }

  handleWheel(event) {
    // Leave pinch-zoom (ctrl+wheel) and browser zoom alone.
    if (event.ctrlKey || event.metaKey) return;
    // The interceptor already checked the target is inside the player.
    if (!event.fromBridge && !this.player.matches(':hover')) return;
    // Leave YouTube's own menus (settings, quality, speed...) to scroll their lists.
    if (!event.fromBridge && event.target && typeof event.target.closest === 'function' && event.target.closest('.ytp-popup')) return;

    event.preventDefault();
    event.stopPropagation();

    const delta = event.deltaY;
    if (delta === 0) return;

    let steps;
    if (event.deltaMode !== 0 || Math.abs(delta) >= ScrollVolumeControl.WHEEL_THRESHOLD) {
      // One discrete notch.
      steps = delta < 0 ? 1 : -1;
      this.wheelAccumulator = 0;
    } else {
      // Fine-grained input: accumulate until a full step is reached.
      if (Math.sign(delta) !== Math.sign(this.wheelAccumulator)) this.wheelAccumulator = 0;
      this.wheelAccumulator += delta;
      const whole = Math.trunc(this.wheelAccumulator / ScrollVolumeControl.WHEEL_THRESHOLD);
      if (whole === 0) return;
      this.wheelAccumulator -= whole * ScrollVolumeControl.WHEEL_THRESHOLD;
      steps = -whole; // negative deltaY (scroll up) raises volume
    }

    const state = this.getVolumeState();
    const shown = state.muted ? 0 : state.volume;
    let next;
    if (steps > 0) {
      // Scrolling up from mute unmutes at the previous level plus one step.
      next = Math.min(100, (state.muted ? state.volume : shown) + steps * this.step);
    } else {
      next = Math.max(0, shown + steps * this.step);
    }

    if (next !== shown) this.setVolume(next);
    // Scrolling on past 0% or 100% gives the indicator a small bump.
    this.showVolumeFeedback(next, next === shown && (next === 0 || next === 100));
  }

  buildFeedback() {
    const root = document.createElement('div');
    root.id = 'yte-volume-feedback';
    root.className = 'yte-volume-feedback';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'yte-volume-icon';
    for (const level of Object.keys(ScrollVolumeControl.ICON_PATHS)) {
      const svg = this.makeIcon(level);
      this.icons[level] = svg;
      iconWrap.appendChild(svg);
    }
    root.appendChild(iconWrap);

    // A slim slider: the fill is scaled, so it glides between levels.
    const track = document.createElement('div');
    track.className = 'yte-volume-track';
    this.fill = document.createElement('div');
    this.fill.className = 'yte-volume-fill';
    track.appendChild(this.fill);
    root.appendChild(track);

    this.textEl = document.createElement('div');
    this.textEl.className = 'yte-volume-text';
    root.appendChild(this.textEl);

    this.player.appendChild(root);
    this.feedbackElement = root;
  }

  makeIcon(level) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'white');
    svg.setAttribute('aria-hidden', 'true');
    const paths = ScrollVolumeControl.ICON_PATHS[level];
    paths.forEach((d, i) => {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      if (level === 'muted' && i === 1) {
        path.setAttribute('stroke', 'white');
        path.setAttribute('stroke-width', '2');
      }
      svg.appendChild(path);
    });
    return svg;
  }

  /**
   * @param {number} volume 0-100
   * @param {boolean} [atLimit] the wheel pushed past 0% or 100%
   */
  showVolumeFeedback(volume, atLimit) {
    if (!this.feedbackElement) this.buildFeedback();

    const level = volume === 0 ? 'muted' : volume < 33 ? 'low' : volume < 66 ? 'medium' : 'high';
    for (const key of Object.keys(this.icons)) {
      this.icons[key].classList.toggle('yte-active', key === level);
    }

    this.fill.style.transform = `scaleX(${volume / 100})`;
    this.textEl.textContent = volume === 0 ? 'Muted' : volume + '%';
    this.feedbackElement.classList.toggle('yte-volume-muted', volume === 0);

    // Restart the bump animation on each push past a limit, even mid-bump.
    this.feedbackElement.classList.remove('yte-volume-limit');
    if (atLimit) {
      void this.feedbackElement.offsetWidth;
      this.feedbackElement.classList.add('yte-volume-limit');
    }

    this.feedbackElement.classList.add('yte-visible');
    clearTimeout(this.feedbackTimeout);
    this.feedbackTimeout = setTimeout(() => {
      if (this.feedbackElement) this.feedbackElement.classList.remove('yte-visible');
    }, ScrollVolumeControl.FEEDBACK_MS);
  }

  /**
   * Wheel forwarded by the page-world interceptor in inject.js, which stops
   * the event before YouTube sees it (otherwise fullscreen scrolls down to
   * the suggestions grid). The event itself is already cancelled.
   */
  handleBridgeWheel() {
    const raw = document.documentElement.getAttribute('data-yte-wheel-event') || '';
    const [deltaY, deltaMode] = raw.split(',').map(Number);
    if (!Number.isFinite(deltaY)) return;
    this.handleWheel({
      deltaY,
      deltaMode: Number.isFinite(deltaMode) ? deltaMode : 0,
      ctrlKey: false,
      metaKey: false,
      fromBridge: true,
      preventDefault() {},
      stopPropagation() {}
    });
  }

  init() {
    if (!this.player) return;
    // Primary path: the page-world interceptor forwards wheels over the player.
    document.addEventListener('yte-wheel', this.handleBridgeWheel);
    document.documentElement.setAttribute('data-yte-wheel', 'on');
    // Fallback if the interceptor is unavailable. passive: false so
    // preventDefault() can stop the page from scrolling.
    this.player.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  cleanup() {
    document.removeEventListener('yte-wheel', this.handleBridgeWheel);
    if (document.documentElement.removeAttribute) document.documentElement.removeAttribute('data-yte-wheel');
    else document.documentElement.setAttribute('data-yte-wheel', 'off');
    if (this.player) this.player.removeEventListener('wheel', this.handleWheel);
    clearTimeout(this.feedbackTimeout);
    if (this.feedbackElement) this.feedbackElement.remove();
    this.feedbackElement = null;
    this.fill = null;
    this.icons = {};
    this.textEl = null;
  }
}
