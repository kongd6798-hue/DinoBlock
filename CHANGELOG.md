# Changelog

## 1.1.0

Targeted network, cosmetic, and optional fingerprinting improvements based on AdBlockBench 1.1.0 results.

- Added cosmetic selectors for video pre-roll, sticky anchor, and affiliate ad containers.
- Added the `openfpcdn.io` domain for FingerprintJS scripts.
- Added targeted third-party privacy path rules for `/analytics/collect`, `/matomo.js`, and `/matomo.php`.
- Added optional experimental fingerprinting protection for canvas and audio readbacks. It is off by default and has per-site exceptions.
- Added browser-level documentation for Privacy Sandbox and Global Privacy Control limits.
- Expanded unit and end-to-end regression tests for dynamic cosmetic elements, privacy path rules, decoys, and optional fingerprinting protection.
- Updated benchmark results and limitation documentation.

## 1.0.1

Targeted filtering improvements from the v1.0.0 benchmark audit.

- Added network rules for eight browser tracker and advertising endpoints that previously passed.
- Added cosmetic selectors for four benchmark ad boxes.
- Added regression coverage for the new selectors and domains.

## 1.0.0

Initial DinoBlock release.
