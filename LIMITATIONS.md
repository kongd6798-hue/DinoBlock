# Limitations

- YouTube ad blocking is best-effort. YouTube changes its player and ad endpoints often. DinoBlock does not promise complete YouTube ad blocking and does not block googlevideo.com video streams.
- Some Adblock Plus rules are not compatible with declarativeNetRequest. Unsupported rules are counted and reported.
- Cookie rejection requires a visible reject control. DinoBlock never accepts optional cookies and does not bypass cookie walls.
- Device telemetry endpoints belong to phones, TVs, and other devices. DinoBlock is a browser extension and cannot block traffic from those devices. It can only block browser requests to listed endpoints. In a browser benchmark it can still score coverage for those hostnames, but it does not protect the device itself.
- DNS benchmark results can come from a DNS filter, the browser, or an extension. DinoBlock does not change DNS settings. Compare tests with DinoBlock disabled to identify the active blocking layer.
- Third-party analytics paths are blocked only for third-party requests. First-party application requests are not blocked globally because they can be required for site functionality.
- The generic `ads.js` and `pagead.js` rules match script URLs by filename. They are intended for ad scripts and avoid names such as `downloads.js`, but a site with non-advertising code at those exact paths can be affected. Add a site exception or disable ad blocking for that site if needed.
- Network beacon blocking covers supported declarativeNetRequest resource types such as `ping`, `xmlhttprequest`, and `image`. It cannot inspect every execution context or every browser networking path.
- The optional fingerprinting setting is off by default. When enabled, it adds small deterministic noise to canvas `getImageData` and audio `getChannelData` readbacks. It can break canvas editors, image tools, audio processing, games, and sign-in or verification flows.
- Canvas `toDataURL` and `toBlob` are not changed. They are used for normal image export, saving, and verification, and changing them adds breakage risk. Offline audio rendering is covered through `AudioBuffer.getChannelData`.
- The optional fingerprinting setting does not hide WebGL, fonts, hardware values, screen metrics, Privacy Sandbox APIs, or Global Privacy Control. It does not make a user unidentifiable.
- Very early page scripts may run before the content script reads settings. Reload open pages after enabling or disabling optional fingerprinting protection.
- Privacy Sandbox APIs are controlled by Chrome. An extension cannot reliably remove them through supported extension APIs. Users can turn off Ad topics, Site-suggested ads, and Ad measurement in Chrome Ad privacy settings.
- Global Privacy Control is a browser/user preference signal. Chrome does not send it by default. DinoBlock does not fabricate it. Use a browser that supports Global Privacy Control if you want sites to receive that signal.
- Do Not Track is deprecated and ignored by most sites. DinoBlock does not claim legal opt-out compliance.
- DinoBlock cannot change browser-wide privacy settings without user action.

## Benchmark notes

AdBlockBench uses weighted checks and a separate server-verification layer. The displayed blocked, leaked, inconclusive, and not-scored counts do not all use the same denominator. Server-verified beacon probes are separate from client-observed requests. The automated browser run was not counted in public stats because the session could not be verified as a regular browser session.

Measured in Chromium 161 with DinoBlock 1.2.0:

- AdBlockBench default: 83/100 overall, network 100/100, cosmetic 100/100, API 0/100. Blocked 24, leaked 4, inconclusive 0, not scored 6. Server verification: 12 confirmed, 0 disagreements, 2 could not verify.
- AdBlockBench with optional fingerprinting enabled: 92/100 overall, network 100/100, cosmetic 100/100, API 53/100 (canvas and audio blocked; Privacy Sandbox and opt-out signals still exposed).
- Remaining AdBlockBench failures are browser-managed: Privacy Sandbox APIs (Topics, Protected Audience, Attribution Reporting, Private State Tokens) and opt-out signals (Global Privacy Control). These cannot be fixed safely through supported Manifest V3 extension APIs.
- TurtleCute ad blocker test: 100% with DinoBlock 1.2.0 (baseline 1.1.0: 35%). All 30 host groups and both ad script checks passed.
- Maurizio Fonte ad blocker test: network 29/29, cosmetic 8/8, device telemetry list coverage 22/25 (1.1.0: 1/25).
- Maurizio Fonte DNS test: reported 29/29 and 8/8 while the extension was active, so it could not distinguish DNS filtering from extension filtering.
