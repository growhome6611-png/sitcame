SiteCam Web/PWA V6.10.1
Based on V6.10.0. Changes only to Web report rendering, category colors, PWA cache and test.
- Quality issue pins and category buttons now dark blue (#164a9c); safety remains red, unclassified gray. Severity colors are independent.
- Report detail value font targets: contractor 86px, severity 112px, repeat 136px, remaining values 112px (double the previous targets). Fit/wrap automatically where required; long names and bilingual severity may need smaller type to preserve the fixed report layout. The severity badge is moved into its label row. Description remains at 112px.
- Found/completed dates shown as DD/MM in PDF, JPG and print. Full dates remain in storage, editing, Excel, and sync; report month/year header is unchanged. Repair duration remains a number of days.
- Report filters, Drive synchronization and Flutter bridge protocol unchanged.
- Chromium offline integration test verifies classification, filter, report date, detail bounds, long description pagination and old/new snapshots. Actual Google Drive, Vercel deployment and physical phones not tested.
Deploy: replace files at existing GitHub repo root and refresh PWA after Vercel deploy. Back up/sync pending local data before any cache/data reset.
