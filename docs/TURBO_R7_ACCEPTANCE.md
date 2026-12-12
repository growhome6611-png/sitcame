# SiteCam V10.3.0 Turbo R7 RC — acceptance gate

Do not merge into main or promote production until physical-device acceptance is recorded.
R1–R6 implementation and CI are not a substitute for Android/iPhone testing.

## Test matrix
Use a test project and synthetic/non-sensitive drawings, preferably 1, 12, and 23 MiB, including rotated and multi-page PDFs. Record device/OS, quality mode, network, cold/warm cache, elapsed time to first usable page, and failures. Compare against V10.2 on the same device/network (at least three runs per case).
- Open PDF cold/warm, switch drawing during download, disconnect/reconnect during chunk retry; verify no stale page appears.
- Zoom/pan at 1x–6x in all modes; verify pin coordinates against reference landmarks and rotated pages.
- Hold to create pin, capture stamped image, edit note, check numbering, return to plan.
- Two devices: create/edit/delete authorized test pins and resolve conflicts; confirm no duplicates.
- Offline: prepare drawing, cold reopen, capture and save, expire grant, reconnect; verify drafts remain and unauthorized content is hidden.
- Export PDF and images; verify quality, pin numbering, filters and Vietnamese/Chinese labels.
- Test admin/member/company/contractor permissions, code revocation, login/logout.
- Verify preview deployment, service worker update, no production configuration changes.
- Use memory profiling where available; verify no crash under repeated opening and zooming.

## Release gate
CI green, preview ready, physical test matrix passed, documented rollback target, explicit production approval.
Known limits: PDF 24 MiB server cap, no progressive first-page loading, no persisted partial download resume. R7 is a release candidate, not a production release.
