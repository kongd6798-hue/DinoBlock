# DinoBlock

DinoBlock | Ad & Privacy Protection

Block Ads. Protect Privacy. Browse Freely.

DinoBlock is a privacy-focused Manifest V3 browser extension for Google Chrome. It blocks advertisements, trackers, cookie annoyances, and distracting page elements using local filtering.

DinoBlock is an independent project in the DinoLinux project family. DinoLinux is not required to use DinoBlock.

Part of the DinoLinux Project Family

- DinoLinux repository: https://github.com/kongd6798-hue/DinoLinux
- License: MIT

## Features

- Network filtering with declarativeNetRequest
- Cosmetic filtering for ad containers, video ad slots, sticky banners, sponsored widgets, and affiliate blocks
- Targeted privacy rules for tracker domains and third-party analytics paths
- YouTube ad slot hiding and skip-button automation
- Automatic cookie-consent rejection where a clear reject option exists
- Distraction blocking for newsletters, popups, social widgets, and promo overlays
- Per-site exceptions, including a separate exception for optional fingerprinting protection
- Custom Adblock Plus style rules
- Optional filter subscriptions
- Local counters for ads, trackers, cookies, distractions, and YouTube events
- English and Italian interface
- Optional experimental fingerprinting protection for canvas and audio readbacks (off by default)

## Build

```bash
npm install
npm run typecheck
npm run build
```

The unpacked extension is created in `dist/`.

## Install in Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Select Load unpacked.
4. Select the `dist` folder.

## Development

```bash
npm run typecheck
npm run build
npm test
npm run test:e2e
```

## Optional fingerprinting protection

DinoBlock includes an experimental, off-by-default privacy setting for canvas and audio readbacks. It adds small deterministic noise to `CanvasRenderingContext2D.getImageData` and `AudioBuffer.getChannelData` results in the page.

This feature is deliberately optional because changing these APIs can break canvas editors, image tools, audio processing, games, and sign-in or verification flows. It can be disabled per website from Website controls. Reload open pages after changing the setting.

It does not hide WebGL, fonts, screen metrics, Privacy Sandbox APIs, or Global Privacy Control. Those surfaces depend on browser settings or remain unsupported.

## Browser-level privacy settings

DinoBlock cannot change Chrome's Privacy Sandbox or Global Privacy Control settings through supported extension APIs.

- In Chrome, open Settings, Privacy and security, and Ad privacy. Turn off ad topics and site-suggested ads.
- Global Privacy Control is a browser or user preference signal. Use a browser that supports it if you want websites to receive that signal. DinoBlock does not fabricate it.

## Known limitations

- YouTube advertising changes frequently. DinoBlock does not promise complete YouTube ad blocking.
- Not every Adblock Plus rule is compatible with declarativeNetRequest.
- Cookie rejection depends on the consent platform exposing a clear reject control.
- Device telemetry scores describe endpoints used by phones and other devices. DinoBlock can only block browser requests to those endpoints.
- DNS benchmark results may reflect a DNS filter instead of, or in addition to, this extension.
- First-party analytics and first-party application paths are not blocked globally. Path rules apply to third-party requests only.
- The optional fingerprinting setting covers canvas and audio readbacks only. It is not a complete anti-fingerprinting solution.

## Benchmark results

Measured in Chromium 161 with DinoBlock 1.1.0. These are local automation observations, not a promise of future results.

### AdBlockBench

Default configuration (optional fingerprinting protection off):

- Overall: 83/100, grade B (previous 1.0.1: 67/100, grade D)
- Network: 100/100, 23 of 23 blocked (previous: 83/100, 19 of 23)
- Cosmetic: 100/100, 13 of 13 blocked (previous: 76/100, 10 of 13)
- API: 0/100, 0 of 4 blocked (previous: 0/100)
- Measured checks: 24 blocked, 4 leaked, 0 inconclusive, 6 not scored
- Server verification: 12 confirmed, 0 disagreements, 2 could not verify

Optional experimental fingerprinting protection enabled:

- Overall: 92/100, grade A
- Network: 100/100
- Cosmetic: 100/100
- API: 53/100, 2 of 4 blocked (canvas and audio readbacks)
- Remaining API leaks: Privacy Sandbox APIs and Opt-out Signals (browser-level settings)

### Maurizio Fonte ad blocker test

Measured in Chromium 161 with DinoBlock 1.1.0:

- Network filtering: 29/29 (100%)
- Cosmetic filtering: 8/8 (100%)
- Device telemetry: 1/25

The DNS benchmark reported 29/29 and 8/8 while the browser extension was active. It could not distinguish DNS filtering from extension filtering.
