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
 * Popup / options page. Reads settings, writes them back on change, and stays
 * in sync if another window changes them. While a slider is dragged, the
 * preview here and open YouTube tabs update live (via storage.local); the
 * synced save happens once, on release, so storage.sync's write quota is
 * never approached.
 */
import { YteSettings } from '../common/settings.js';

const $ = (id) => document.getElementById(id);

const scrollVolume = $('scrollVolume');
const volumeStepRow = $('volumeStepRow');
const preview = $('preview');
const status = $('status');
const statusText = $('statusText');
const sliders = {
  volumeStep: { input: $('volumeStep'), output: $('volumeStepValue'), unit: '%' },
  barHeight: { input: $('barHeight'), output: $('barHeightValue'), unit: ' px' },
  labelFontSize: { input: $('labelFontSize'), output: $('labelFontSizeValue'), unit: ' px' },
  labelBgOpacity: { input: $('labelBgOpacity'), output: $('labelBgOpacityValue'), unit: '%' }
};

/** What the controls show right now, including an unreleased slider drag. */
let state = YteSettings.normalize(null);
/** The last values known to be in storage, so a finished drag saves only once. */
let savedState = YteSettings.normalize(null);
let statusTimer = 0;

/** Readable corner names, for tooltips and screen readers. */
const CORNER_NAMES = {
  'top-left': 'Top left',
  'top-right': 'Top right',
  'bottom-left': 'Bottom left',
  'bottom-right': 'Bottom right',
  off: 'Off'
};

/**
 * Builds a row of corner buttons per label (radio inputs named after the
 * setting, e.g. chapterPosition), plus an Off button that turns the label off.
 */
function buildPositionPickers() {
  const radios = [];
  for (const row of document.querySelectorAll('.pos-row')) {
    const label = row.dataset.label;
    const group = row.querySelector('.corners');
    const values = YteSettings.POSITIONS.concat(['off']);
    for (const value of values) {
      const option = document.createElement('label');
      option.className = 'corner-opt';
      option.title = CORNER_NAMES[value];
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = label + 'Position';
      input.value = value;
      input.className = 'sr-only';
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      if (value === 'off') {
        icon.className = 'corner-off';
        icon.textContent = 'Off';
      } else {
        icon.className = 'corner-icon corner-' + value;
      }
      const name = document.createElement('span');
      name.className = 'sr-only';
      name.textContent = CORNER_NAMES[value];
      option.append(input, icon, name);
      // Off sits in its own column so the corner buttons line up across rows.
      (value === 'off' ? row.querySelector('.off-slot') : group).appendChild(option);
      radios.push(input);
    }
  }
  return radios;
}

const positionRadios = buildPositionPickers();

/** The value a position radio group should show: its corner, or Off for a hidden label. */
function positionValue(name) {
  if (!state[YteSettings.showKey(name.replace('Position', ''))]) return 'off';
  return state[name];
}

const previewCorners = {};
for (const corner of preview.querySelectorAll('.pv-corner')) previewCorners[corner.dataset.corner] = corner;
const previewLabels = {};
for (const label of preview.querySelectorAll('.preview-label')) previewLabels[label.dataset.label] = label;

/** The popup is about 1/3 the width of a real player, so labels are scaled down to look right. */
const PREVIEW_FONT_SCALE = 0.8;

for (const key of Object.keys(sliders)) {
  const [lo, hi] = YteSettings.LIMITS[key];
  sliders[key].input.min = lo;
  sliders[key].input.max = hi;
}

function showVersion() {
  const runtime = (typeof browser !== 'undefined' && browser.runtime) ||
    (typeof chrome !== 'undefined' && chrome.runtime) || null;
  const version = runtime && runtime.getManifest ? runtime.getManifest().version : '';
  if (!version) return;
  const el = $('version');
  el.textContent = 'v' + version;
  el.classList.remove('hidden');
}

/** Fills the slider track up to the thumb. */
function paintSlider(input) {
  const lo = Number(input.min);
  const hi = Number(input.max);
  const p = hi > lo ? (Number(input.value) - lo) / (hi - lo) : 0;
  input.style.setProperty('--p', String(p));
}

function renderPreview() {
  preview.style.setProperty('--pv-bar', state.barHeight + 'px');
  preview.style.setProperty('--pv-font', (state.labelFontSize * PREVIEW_FONT_SCALE).toFixed(1) + 'px');
  preview.style.setProperty('--pv-bg', String(state.labelBgOpacity / 100));
  for (const label of YteSettings.LABELS) {
    preview.classList.toggle('no-' + label, !state[YteSettings.showKey(label)]);
  }
  // Same corner layout as the real player: labels appended in a fixed order.
  for (const label of YteSettings.LABELS) {
    const corner = previewCorners[state[label + 'Position']];
    if (corner) corner.appendChild(previewLabels[label]);
  }
  const topLeftUsed = YteSettings.LABELS.some((label) =>
    state[label + 'Position'] === 'top-left' && state[YteSettings.showKey(label)]);
  preview.classList.toggle('has-top-left', topLeftUsed);
}

function renderVolumeStepEnabled() {
  sliders.volumeStep.input.disabled = !state.scrollVolume;
  volumeStepRow.classList.toggle('is-disabled', !state.scrollVolume);
}

function render(settings) {
  state = Object.assign({}, settings);
  savedState = Object.assign({}, settings);
  scrollVolume.checked = state.scrollVolume;
  for (const radio of positionRadios) radio.checked = radio.value === positionValue(radio.name);
  for (const key of Object.keys(sliders)) {
    const { input, output, unit } = sliders[key];
    input.value = state[key];
    output.textContent = state[key] + unit;
    paintSlider(input);
  }
  renderVolumeStepEnabled();
  renderPreview();
}

function flash(text, isError) {
  statusText.textContent = text;
  status.classList.toggle('is-error', !!isError);
  status.classList.add('is-visible');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => status.classList.remove('is-visible'), 1400);
}

async function save(partial) {
  try {
    await YteSettings.save(partial);
    flash('Saved');
  } catch (e) {
    flash('Could not save', true);
  }
}

scrollVolume.addEventListener('change', () => {
  state.scrollVolume = savedState.scrollVolume = scrollVolume.checked;
  renderVolumeStepEnabled();
  save({ scrollVolume: state.scrollVolume });
});

for (const radio of positionRadios) {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    const show = YteSettings.showKey(radio.name.replace('Position', ''));
    const partial = radio.value === 'off'
      ? { [show]: false }
      : { [radio.name]: radio.value, [show]: true };
    Object.assign(state, partial);
    Object.assign(savedState, partial);
    renderPreview();
    save(partial);
  });
}

/** Sends the in-progress values to open YouTube tabs, at most once per frame. */
let livePending = false;
function sendLivePreview() {
  if (livePending) return;
  livePending = true;
  requestAnimationFrame(() => {
    livePending = false;
    YteSettings.preview(state).catch(() => {});
  });
}

/**
 * Sliders glide freely while held (step "any") so the bar and labels change
 * smoothly instead of jumping between whole pixels, then settle on the
 * nearest whole value on release. Keyboard arrows keep whole steps.
 */
for (const key of Object.keys(sliders)) {
  const { input, output, unit } = sliders[key];
  const smooth = key !== 'volumeStep'; // the volume step has no visual to animate
  const settle = () => {
    if (!smooth) return;
    const whole = Math.round(Number(input.value));
    input.step = '1';
    input.value = whole;
    state[key] = whole;
    paintSlider(input);
    renderPreview();
  };

  /** Settles and saves; safe to call twice (change and pointerup both end a drag). */
  const commit = () => {
    settle();
    output.textContent = state[key] + unit;
    // Also covers a drag that rounds back to the saved value, which saves nothing.
    sendLivePreview();
    if (state[key] !== savedState[key]) {
      savedState[key] = state[key];
      save({ [key]: state[key] });
    }
  };

  if (smooth) {
    input.addEventListener('pointerdown', () => { input.step = 'any'; });
    // A press without a drag fires no change event; settle after any change has run.
    input.addEventListener('pointerup', () => setTimeout(commit, 0));
    input.addEventListener('pointercancel', commit);
  }
  input.addEventListener('input', () => {
    state[key] = Number(input.value);
    output.textContent = Math.round(state[key]) + unit;
    paintSlider(input);
    renderPreview();
    sendLivePreview();
  });
  input.addEventListener('change', commit);
}

$('reset').addEventListener('click', async () => {
  await save(YteSettings.DEFAULTS);
  render(await YteSettings.load());
});

showVersion();
YteSettings.onChange(render);
YteSettings.load().then((settings) => {
  render(settings);
  // Two frames: the first paints the saved state, then transitions come on.
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('ready')));
});
