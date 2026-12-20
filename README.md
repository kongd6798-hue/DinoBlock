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
- Curated tracker domains for analytics, affiliate networks, social pixels, error trackers, session replay, fingerprinting, A/B testing, cryptominers, and device-maker telemetry
- Targeted privacy rules for tracker domains and third-party analytics paths
- Optional email marketing tracker filtering (on by default), live chat widget filtering, and consent manager script blocking (both off by default)
- Precise script-path rules for ad scripts named `ads.js` and `pagead.js`
- YouTube ad slot hiding and skip-button automation
- Automatic cookie-consent rejection where a clear reject option exists
- Distraction blocking for newsletters, popups, social widgets, and promo overlays
- Per-site exceptions, including a separate exception for optional fingerprinting protection
- Custom Adblock Plus style rules
- Optional filter subscriptions
- Local counters for ads, trackers, cookies, distractions, and YouTube events
- English and Italian interface
- Optional experimental fingerprinting protection for canvas and audio readbacks (off by default)
- Optional user-controlled Global Privacy Control signal (off by default)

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

Other fingerprinting surfaces were evaluated and are not changed. Canvas `toDataURL` and `toBlob` can be used for normal export, saving, and verification, and changing them adds breakage risk. Offline audio rendering uses `AudioBuffer.getChannelData`, so it is covered by the audio readback rule. WebGL, font enumeration, hardware values, and screen metrics are informational surfaces that safe extension overrides cannot make consistent without breaking rendering or increasing uniqueness. The setting does not hide Privacy Sandbox APIs or Global Privacy Control.

## Optional privacy controls

- **Email marketing tracker filtering** is on by default. It blocks third-party email marketing pixels, click trackers, and messaging scripts in web pages. It does not read email inboxes. Blocking `list-manage.com` can break embedded Mailchimp signup forms on some sites.
- **Live chat tracker filtering** is off by default because it also removes real customer support chat widgets.
- **Block consent manager scripts** is off by default. It can hide a consent banner and prevent a site from showing its own choices. It does not give consent.
- **Global Privacy Control** is off by default. When enabled, DinoBlock sets `navigator.globalPrivacyControl` to true and adds a dynamic `Sec-GPC: 1` HTTP request header rule. Chrome needs optional HTTPS host access for header changes and prompts for it when the setting is enabled. Without that permission, only the JavaScript signal applies. Dedicated Worker globals are not patched. This is a user preference, not automatic legal compliance.

## Browser-level privacy settings

DinoBlock cannot change Chrome's Privacy Sandbox settings through supported extension APIs.

- Chrome 153 deprecated Topics, Protected Audience, Attribution Reporting, and related ad APIs, and newer Chrome removes them. In older Chrome, open Settings, Privacy and security, and Ad privacy. Turn off Ad topics, Site-suggested ads, and Ad measurement.
- DinoBlock never sends Global Privacy Control unless the user enables the GPC setting. It never fabricates Do Not Track.

## Known limitations

- YouTube advertising changes frequently. DinoBlock does not promise complete YouTube ad blocking and leaves `s.youtube.com` and `redirector.googlevideo.com` unblocked to avoid affecting watch behavior.
- JW Player library host `ssl.p.jwpcdn.com` is not blocked because it also serves the player itself.
- Not every Adblock Plus rule is compatible with declarativeNetRequest.
- Cookie rejection depends on a visible reject control. Cross-origin consent iframes and closed shadow roots cannot be inspected.
- Affiliate hosts are blocked for subresources only, so product-link navigation is preserved. DinoBlock does not remove affiliate query parameters.
- Device telemetry scores describe endpoints used by phones and other devices. DinoBlock can only block browser requests to those endpoints.
- DNS benchmark results may reflect a DNS filter instead of, or in addition to, this extension.
- First-party analytics and first-party application paths are not blocked globally. Path rules apply to third-party requests only, except for the generic `ads.js` and `pagead.js` script-name rules.
- Generic script-name rules can affect a site that uses those exact script names for non-advertising code. Disable ad blocking or add a site exception on that site if needed.
- The optional fingerprinting setting covers canvas and audio readbacks only. It is not a complete anti-fingerprinting solution.

## Benchmark results

Measured in Playwright Chromium 161 (`HeadlessChrome/161.0.0.0`) with DinoBlock 1.3.0. These are local automation observations, not a promise of future results. Branded Google Chrome unpacked-extension testing was not used.

### Super Adblock Test

Default configuration:

- Overall weighted score: 95% (465 of 482 blocked). User-provided v1.2.0 baseline: Ad Network 77%, Tracker 59%, Video 53%, Affiliate 0%, Telemetry/OEM 72%, Consent/Experiment 23%, Advanced Risky 57%.
- Ad Network Blocking: 158/160 (99%)
- Tracker Blocking: 160/162 (99%)
- Video Ad Blocking: 16/17 (94%)
- Affiliate / Redirect Blocking: 23/23 (100%)
- Telemetry / OEM Blocking: 69/69 (100%)
- Consent / Experiment Blocking: 10/22 (45%)
- Advanced Risky Host Checks: 14/14 (100%)

Optional consent manager and live chat blocking enabled:

- Overall weighted score: 99% (479 of 482 blocked)
- Consent Management: 15/15 (100%)
- Email Tracking & Live Chat: 14/14 (100%)
- Tracker Blocking: 162/162 (100%)

Remaining 3 probes are intentional compatibility exclusions: `s.youtube.com`, `redirector.googlevideo.com`, and `ssl.p.jwpcdn.com`.

### AdBlockBench

Default configuration (optional fingerprinting protection off, GPC off):

- Overall: 83/100, grade B
- Network: 100/100, 23 of 23 blocked
- Cosmetic: 100/100, 13 of 13 blocked
- API: 0/100, 0 of 4 scored checks
- Measured checks: 24 blocked, 4 leaked, 0 inconclusive, 6 not scored
- Server verification: 12 confirmed, 0 disagreements, 2 could not verify

Optional experimental fingerprinting protection and Global Privacy Control enabled:

- Overall: 94/100, grade A
- Network: 100/100
- Cosmetic: 100/100
- API: 65/100, 3 of 4 scored checks (canvas, audio, and opt-out signals)
- Measured checks: 27 blocked, 1 leaked, 0 inconclusive, 6 not scored
- Remaining API leak: Privacy Sandbox APIs (browser-controlled)

### TurtleCute ad blocker test

- DinoBlock 1.3.0: 100%, 130 of 130 blocked, with both `ads.js` and `pagead.js` checks blocked.

The result is from the local automation profile and does not claim that every live website is fully clean.

### Maurizio Fonte ad blocker test

- Network filtering: 29/29 (100%)
- Cosmetic filtering: 8/8 (100%)
- Device telemetry coverage in the browser test list: 25/25

The DNS benchmark reported 29/29 and 8/8 while the browser extension was active. It could not distinguish DNS filtering from extension filtering. DinoBlock does not change DNS settings.
