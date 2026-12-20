# Testing

## Automated checks

Run these commands from the project root:

```bash
npm run typecheck
npm run test:unit
npm run build
npm run test:e2e
```

`npm run test:all` runs the same checks in sequence.

## Unit tests

Unit tests cover:

- Domain normalization and subdomain matching.
- Cosmetic selectors for benchmark ad boxes, video pre-roll, sticky banners, and affiliate containers.
- Privacy domain and targeted path rules, including expanded tracker, social, error tracking, affiliate, cryptominer, and device-telemetry domains.
- Generic `ads.js` and `pagead.js` regex script rules and their site-exception allow rules.
- Default settings, normalization, and per-site behavior for optional fingerprinting protection and Global Privacy Control.
- New optional email, live chat, and consent rulesets, their defaults, and site privacy exceptions.
- GPC dynamic header rule creation and rule validation.
- Multilingual cookie reject labels and consent manager container/button selectors.
- Content-script event clamping.

## End-to-end tests

`tests/e2e/run.mjs` uses Playwright Chromium with an unpacked build from `dist/`. It checks:

- Network blocking for ad and tracker requests, including `ads.youtube.com`, `stats.wp.com`, affiliate, fingerprinting, OEM telemetry, email tracking, and video ad hosts, plus the generic `/js/widget/ads.js` path.
- Third-party `/analytics/collect` path blocking and decoy path allowance.
- Decoy script `/downloads.js` is not blocked by the `ads.js` regex rule.
- Cosmetic hiding of initial and dynamically inserted ad containers.
- Cookie banner reject-button handling, including a shadow-root consent button with a German reject label, and checks that the Accept button is not clicked.
- Optional fingerprinting protection disabled by default and active after enabling.
- Canvas and audio readback changes are consistent across repeated calls when fingerprinting protection is enabled.
- Global Privacy Control JavaScript signal stays off by default and becomes true after enabling.
- A dynamic `modifyHeaders` rule for `Sec-GPC` is created when GPC is enabled.
- Optional live chat and consent rulesets are off by default, and their hosts are blocked after enabling.
- Popup page loading.

The test uses a temporary browser profile. It does not change the normal browser profile.

## GPC HTTP header check

The end-to-end test checks JavaScript behavior and header-rule creation. A separate temporary test build was used to check the HTTP header: a copy of `dist/` added host permission for a local `http://127.0.0.1` test server. With GPC off, the server received no `Sec-GPC` header. With GPC on, the server received `Sec-GPC: 1` and the page received `navigator.globalPrivacyControl === true`. In the shipped extension, the header needs the optional HTTPS host permission that Chrome prompts for when the user enables GPC. Without that permission, only the JavaScript signal applies.

## Real-browser benchmark reproduction

DinoBlock 1.3.0 was measured in Playwright Chromium 161 (`HeadlessChrome/161.0.0.0`) against:

- https://superadblocktest.com/
- https://adblockbench.com/
- https://adblock.turtlecute.org/
- https://www.mauriziofonte.it/strumenti/test-adblocker

Super Adblock Test default configuration:

- Weighted score: 95%, 465 of 482 blocked.
- Ad Network Blocking: 158/160 (99%).
- Tracker Blocking: 160/162 (99%).
- Video Ad Blocking: 16/17 (94%).
- Affiliate / Redirect Blocking: 23/23 (100%).
- Telemetry / OEM Blocking: 69/69 (100%).
- Consent / Experiment Blocking: 10/22 (45%).
- Advanced Risky Host Checks: 14/14 (100%).
- Remaining probes: `s.youtube.com`, `redirector.googlevideo.com`, `ssl.p.jwpcdn.com`.

Super Adblock Test with optional consent manager and live chat blocking enabled:

- Weighted score: 99%, 479 of 482 blocked.
- Consent Management: 15/15 (100%).
- Email Tracking & Live Chat: 14/14 (100%).
- Tracker Blocking: 162/162 (100%).

AdBlockBench results with the default configuration:

- Overall: 83/100, grade B.
- Network: 100/100, 23 of 23.
- Cosmetic: 100/100, 13 of 13.
- API: 0/100, 0 of 4.
- Blocked 24, leaked 4, inconclusive 0, not scored 6.
- Server verification: 12 confirmed, 0 disagreements, 2 could not verify.

AdBlockBench results with optional fingerprinting and Global Privacy Control enabled:

- Overall: 94/100, grade A.
- Network: 100/100.
- Cosmetic: 100/100.
- API: 65/100, 3 of 4.
- Blocked 27, leaked 1, not scored 6.
- Opt-out Signals passed. Remaining API leak: Privacy Sandbox APIs.

TurtleCute ad blocker test:

- DinoBlock 1.3.0: 100%, 130 of 130 blocked, with both `ads.js` and `pagead.js` checks blocked.

Maurizio Fonte ad blocker test with DinoBlock 1.3.0:

- Network: 29/29 (100%).
- Cosmetic: 8/8 (100%).
- Device telemetry list coverage: 25/25.

The DNS benchmark could not distinguish DNS filtering from the active browser extension. It reported 29/29 and 8/8 with the extension loaded.

## Website compatibility checks

A small Playwright Chromium pass with DinoBlock 1.3.0 default settings loaded these sites without extension-caused page errors:

- YouTube homepage: HTTP 200, no page errors.
- English Wikipedia: HTTP 200, no page errors.
- Amazon homepage: HTTP 202, no page errors.
- GitHub homepage: HTTP 200, no page errors.
- BBC News: HTTP 200, no page errors.
- MDN Canvas API page: HTTP 200, no page errors.
- Gmail: HTTP 200, no page errors.
- Google Accounts sign-in page: HTTP 200, no page errors.
- Facebook login page: HTTP 200, no page errors.

These checks confirm page loading and absence of page-level script errors. They do not prove every interactive flow on each site.

## YouTube playback check

A live Playwright Chromium check on `https://www.youtube.com/watch?v=jNQXAC9IVRw` with DinoBlock 1.3.0 default settings showed:

- Video loaded, `readyState` 4, duration 19.02 seconds, no media or page errors.
- Playback advanced to about 1.7 seconds with the extension loaded and about 2.7 seconds without the extension in the same headless setup. The headless player paused in both cases.
- No ad overlay was shown.
- The YouTube module was not modified in this release.

This was one short video check. Seeking, fullscreen, subtitles, playlists, Shorts, and repeated ad scenarios were not exhaustively re-tested.

## Browser observations

- Benchmark browser: Playwright Chromium 161, headless.
- Real branded Google Chrome was not used for these automated benchmark runs.
- Branded Google Chrome automation with unpacked extensions may be blocked by Chrome's removal of `--load-extension`.
- AdBlockBench was not counted in its public stats because the automated session could not be verified as a regular browser session. Local scores are still reported above.
