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
- Cosmetic filtering for ad containers and sponsored widgets
- YouTube ad slot hiding and skip-button automation
- Automatic cookie-consent rejection where a clear reject option exists
- Distraction blocking for newsletters, popups, social widgets, and promo overlays
- Per-site exceptions
- Custom Adblock Plus style rules
- Optional filter subscriptions
- Local counters for ads, trackers, cookies, distractions, and YouTube events
- English and Italian interface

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
```

## Known limitations

- YouTube advertising changes frequently. DinoBlock does not promise complete YouTube ad blocking.
- Not every Adblock Plus rule is compatible with declarativeNetRequest.
- Cookie rejection depends on the consent platform exposing a clear reject control.
- Device telemetry scores describe endpoints used by phones and other devices. DinoBlock can only block browser requests to those endpoints.
- DNS benchmark results may reflect a DNS filter instead of, or in addition to, this extension.

## Benchmark results

Measured in Chromium 161 with DinoBlock 1.0.1 on the Maurizio Fonte ad blocker test:

- Network filtering: 29/29 (100%).
- Cosmetic filtering: 8/8 (100%).
- Device telemetry: 1/25.
