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
- Privacy domain and targeted path rules.
- Default settings and per-site behavior for optional fingerprinting protection.
- Content-script event clamping.

## End-to-end tests

`tests/e2e/run.mjs` uses Playwright Chromium with an unpacked build from `dist/`. It checks:

- Network blocking for ad and tracker requests.
- Third-party `/analytics/collect` path blocking and decoy path allowance.
- Cosmetic hiding of initial and dynamically inserted ad containers.
- Optional fingerprinting protection disabled by default and active after enabling.
- Canvas and audio readback changes when fingerprinting protection is enabled.
- Popup page loading.

The test uses a temporary browser profile. It does not change the normal browser profile.

## Real-browser benchmark reproduction

DinoBlock 1.1.0 was measured in Playwright Chromium 161 against:

- https://adblockbench.com/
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

Maurizio Fonte ad blocker test with DinoBlock 1.1.0:

- Network: 29/29 (100%).
- Cosmetic: 8/8 (100%).
- Device telemetry: 1/25.

The DNS benchmark could not distinguish DNS filtering from the active browser extension. It reported 29/29 and 8/8 with the extension loaded.

## Browser observations

- Benchmark browser: Playwright Chromium 161, headless.
- Real branded Google Chrome was not used for these automated benchmark runs.
- Branded Google Chrome automation with unpacked extensions may be blocked by Chrome's removal of `--load-extension`.
- YouTube playback was not re-tested in a live ad scenario in this release.
