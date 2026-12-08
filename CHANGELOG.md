# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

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

[Unreleased]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/ans-ib/Minimal-Bar-for-YouTube/releases/tag/v1.0.0
