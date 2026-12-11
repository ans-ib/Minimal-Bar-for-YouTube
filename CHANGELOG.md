# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.4.0] - 2026-12-11

### Added
- Live streams: the time label shows how long the stream has been live (e.g. `1:23:45`, or `37d 2:09:38` for a 24/7 stream) with a red dot, instead of meaningless buffer times. When you rewind, it shows `position / live` with a grey dot. The bar spans the part of the stream you can rewind to and is full at the live edge, and clicking it seeks within that part. Recordings of past streams are unchanged.
- The chapter and time labels can now be turned off, like the quality label: each row in Label positions has an Off button.

### Changed
- Redesigned volume indicator: a rounded pill with a smooth slider instead of ten small bars. It pops in, reads "Muted" at 0, and gives a small bump when you scroll past 0% or 100%.

### Fixed
- The minimal bar now uses the same colours as YouTube's own bar: a dark grey track and a lighter grey loaded part that stay visible on bright scenes (they used to almost vanish), and the red that eases into pink at the playhead.
- The extension now also runs on live links (`youtube.com/live/…` and a channel's `/live` page), not only on `/watch` pages.

## [1.3.3] - 2026-12-10

### Fixed
- The chapter, quality and time labels no longer show the ad's quality and length while an ad plays with the controls hidden.

## [1.3.2] - 2026-12-10

### Added
- The minimal bar now shows how much of the video is loaded ahead, as a lighter grey layer like YouTube's own bar.

### Fixed
- The mouse wheel scrolls YouTube's own player menus again (settings, quality, speed) instead of changing the volume.

## [1.3.1] - 2026-12-08

### Added
- The quality label now shows when YouTube's Auto chose the quality: the name is no longer bold, and if a higher quality is available it is hinted after it, e.g. `HD ↑4K`. A quality picked by hand stays bold.
- Label positions: put the chapter, quality and time labels in any corner of the player (top or bottom, left or right). Labels that share a corner line up side by side and never overlap, and a long chapter name is shortened rather than running into the other side. Quality can also be turned off here. This replaces the "swap sides" option; a swapped layout carries over.

### Changed
- The quality now has its own label instead of sharing one with the time.
- Quality names: 1080p is now shown as HD and 1440p as QHD, and 720p and lower keep YouTube's own wording (e.g. `720p60`). 4K and 8K are unchanged.

## [1.3.0] - 2026-12-08

### Added
- Video quality label: the quality YouTube is playing is shown in front of the time while the controls are hidden, by its familiar name (HD, Full HD, 2K, 4K, 8K) plus the frame rate above 30fps and HDR. It can be turned off in the settings.

## [1.2.0] - 2026-11-29

### Added
- Label backdrop setting: choose how dark the box behind the chapter and time labels is, from 0% (text only) to 100%.
- Label position setting: show the time on the left and the chapter name on the right.

### Changed
- Redesigned settings popup with a live preview of the bar and labels, grouped sections, and light and dark themes.
- Appearance sliders now update open YouTube tabs live and smoothly while dragging; the setting is saved on release.

## [1.1.1] - 2026-11-03

### Fixed
- In fullscreen, scrolling down over the video to lower the volume no longer also scrolls YouTube to its suggestions grid.

## [1.1.0] - 2026-10-05

### Added
- Volume step setting: choose how much one wheel notch changes the volume, from 1% to 20%.

### Fixed
- The volume was sometimes not remembered when more than one YouTube tab had been open. The most recently set volume now applies whenever a video starts.

## [1.0.1] - 2026-09-20

### Changed
- The license text now ships inside the extension package.
- The Firefox build requires Firefox 142 or newer.
- Popup styles are compiled with Tailwind CSS 4. No visible change.

## [1.0.0] - 2026-09-18

### Added
- Minimal progress bar with one segment per chapter, shown while YouTube's
  controls are hidden, with chapter and time labels.
- Mouse-wheel volume control with an on-screen indicator. Trackpad input is
  smoothed, ctrl+wheel is left to the browser, scrolling up from mute unmutes.
- The wheel-set volume is saved the same way YouTube saves slider changes, so
  it is restored on the next visit.
- Settings popup (also the options page): wheel volume on/off, bar thickness,
  label text size. Stored with `storage.sync` and applied live.
- Builds for Chrome, Brave, Edge and other Chromium browsers, and for Firefox 142+.

### Fixed
- The chapter label no longer shows YouTube's "In this video" placeholder on
  videos without creator chapters.

[Unreleased]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.3.3...v1.4.0
[1.3.3]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.3.2...v1.3.3
[1.3.2]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/releases/tag/v1.0.0
