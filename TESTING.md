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
- Privacy domain and targeted path rules, including the expanded tracker and device-telemetry domains.
- Generic `ads.js` and `pagead.js` regex script rules and their site-exception allow rules.
- Default settings and per-site behavior for optional fingerprinting protection.
- Content-script event clamping.

## End-to-end tests

`tests/e2e/run.mjs` uses Playwright Chromium with an unpacked build from `dist/`. It checks:

- Network blocking for ad and tracker requests, including `ads.youtube.com`, `stats.wp.com`, and the generic `/js/widget/ads.js` path.
- Third-party `/analytics/collect` path blocking and decoy path allowance.
- Decoy script `/downloads.js` is not blocked by the `ads.js` regex rule.
- Cosmetic hiding of initial and dynamically inserted ad containers.
- Cookie banner reject-button handling.
- Optional fingerprinting protection disabled by default and active after enabling.
- Canvas and audio readback changes are consistent across repeated calls when fingerprinting protection is enabled.
- Popup page loading.

The test uses a temporary browser profile. It does not change the normal browser profile.

## Real-browser benchmark reproduction

DinoBlock 1.2.0 was measured in Playwright Chromium 161 (`HeadlessChrome/161.0.0.0`) against:

- https://adblockbench.com/
- https://adblock.turtlecute.org/
- https://www.mauriziofonte.it/strumenti/test-adblocker
- https://www.mauriziofonte.it/strumenti/test-blocco-dns

AdBlockBench results with the default configuration:

- Overall: 83/100, grade B.
- Network: 100/100, 23 of 23.
- Cosmetic: 100/100, 13 of 13.
- API: 0/100, 0 of 4.
- Blocked 24, leaked 4, inconclusive 0, not scored 6.
- Server verification: 12 confirmed, 0 disagreements, 2 could not verify.

AdBlockBench results with the optional experimental fingerprinting setting enabled:

- Overall: 92/100, grade A.
- Network: 100/100.
- Cosmetic: 100/100.
- API: 53/100, 2 of 4 (canvas and audio).
- Remaining API leaks: Privacy Sandbox APIs and Opt-out Signals.

TurtleCute ad blocker test:

- DinoBlock 1.1.0 baseline: 35%, with 22 of 30 host groups failing and both ad script checks passing through.
- DinoBlock 1.2.0: 100%, all 30 host groups passing, static and dynamic cosmetic ads hidden, and both `ads.js` and `pagead.js` checks blocked.

Maurizio Fonte ad blocker test with DinoBlock 1.2.0:

- Network: 29/29 (100%).
- Cosmetic: 8/8 (100%).
- Device telemetry list coverage: 22/25.

The DNS benchmark could not distinguish DNS filtering from the active browser extension. It reported 29/29 and 8/8 with the extension loaded.

## Website compatibility checks

A small manual Playwright Chromium pass with DinoBlock 1.2.0 default settings loaded these sites without extension-caused page errors:

- YouTube homepage: HTTP 200, player present, no page errors.
- English Wikipedia article: HTTP 200, no page errors.
- Amazon homepage: HTTP 202, no page errors.
- GitHub homepage: HTTP 200, no page errors.
- BBC News: HTTP 200, no page errors.
- MDN Canvas API page: HTTP 200, no page errors.
- X/Twitter: navigation returned an HTTP error page to the automated browser. This was not caused by DinoBlock page errors and was not verified as a compatibility failure.

These checks confirm page loading and absence of page-level script errors. They do not prove every interactive flow on each site.

## YouTube playback check

A live Playwright Chromium check on `https://www.youtube.com/watch?v=jNQXAC9IVRw` with DinoBlock 1.2.0 default settings showed:

- Video loaded and advanced to about 1.97 seconds.
- `readyState` 4, duration 19.02 seconds, no media error.
- No ad overlays or skip buttons were shown.
- No page errors.
- The YouTube module was not modified in this release.

This was one short video check. Seeking, fullscreen, subtitles, playlists, Shorts, and repeated ad scenarios were not exhaustively re-tested.

## Browser observations

- Benchmark browser: Playwright Chromium 161, headless.
- Real branded Google Chrome was not used for these automated benchmark runs.
- Branded Google Chrome automation with unpacked extensions may be blocked by Chrome's removal of `--load-extension`.
- AdBlockBench was not counted in its public stats because the automated session could not be verified as a regular browser session. Local scores are still reported above.
