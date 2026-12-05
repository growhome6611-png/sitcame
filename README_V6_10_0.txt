SiteCam Web/PWA V6.10.0 - Issue classification and report improvements
Based on the uploaded V6.9.2 source. No OAuth, Vercel settings, or Flutter bridge protocol changes.

Changes:
- The regular Web/PWA drawing pin note editor now has Safety, Quality, and Unclassified buttons. Existing pins without an issueType remain Unclassified. Selecting a type and saving updates the local pin and existing Drive sync hook; Cancel does not change the pin.
- Drawing pin colors: Safety red, Quality green, Unclassified gray. A check symbol identifies closed pins independently of their category. Existing marker shape/severity settings remain available.
- PDF, printed report and report JPG pages use 112px instead of 56px for issue descriptions, with proportional 136px line spacing and automatic continuation pages. Other typography stays the same. The Excel report keeps its existing font sizes.
- Report filters: All/Safety/Quality/Unclassified, all/not completed/completed/overdue, combined with existing drawing and contractor filters. PDF, JPG, print and Excel use the same selected scope, including the preview, automatic translation, summary and marked drawing pages. Filtered report titles change accordingly (Vietnamese, English, Chinese; English fallback for new labels in other languages).
- Web Drive live packages and handover packages now preserve issueType. Legacy snapshots without the field can still be imported. Incoming legacy live records lacking the field preserve an existing local category. Update all Web/PWA clients before using this feature. Old clients may discard issueType or reject new handover snapshots; do not downgrade or restore old backups over new data.
- New service worker cache version to refresh installed PWA assets. The separate Flutter bridge is not modified; its existing category-preservation and guarded editing behavior remains intact.

Verification:
- Chromium offline test with mocked localStorage/Drive hook: save/cancel, persisted category, colors, filters, bilingual title, 42-page long-note pagination without missing text, old/new snapshot validation; no page errors.
- All five existing Node test suites passed. Syntax checks passed for 12 inline JS scripts and four modified standalone JS scripts.
- Actual Google Drive accounts, Vercel deployment, native Flutter and physical phones not tested.

Deployment: back up your existing repository, then upload/replace the contents of this ZIP at the GitHub repository root (index.html, service-worker.js, etc.). Deploy the existing Vercel project. Refresh each device to obtain V6.10.0. Do not clear site data before backing up or syncing local work. The ZIP includes the existing source files and historical documentation; the new browser test is test_web_issue_types.py.
