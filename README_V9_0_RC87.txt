SiteCam V9.0 RC8.7 - Fast local save / independent outbox

Update v8-internal only. This release includes RC8.6 photo-first behavior.
Use the cumulative RC8.5-to-RC8.7 patch if your header is RC8.5.
Do not clear site data, sign out, or change Firebase. Close other unused
SiteCam tabs only after protecting any unsaved work.

New operations use a per-operation localStorage journal scoped to Firebase UID.
A note is committed synchronously before the editor closes. The UI does not
await IndexedDB, network, Firebase, or another pending upload. Photos still
need JPEG preparation before the local commit. The queue sends one operation
at a time, retries after network failure, and retains the operation ID.
Server version checks and the RC8.6 photo-before-note dependency are retained.

Existing IndexedDB and legacy localStorage drafts are not erased. Recovery of
the previous store runs separately, retries periodically, and merges readable
old drafts into the visible queue. While that store is inaccessible, the queue
count/backup may be incomplete; do not clear site data or change accounts.
If an old and new edit to the same pin conflict, the server version check
blocks the conflicting edit for review, rather than silently overwriting it.

Browser localStorage capacity is limited (depends on device, origin and other
SiteCam data). The nominal queue cap is 100, but storage may fill earlier,
especially with photos. If writing fails the editor retains note/photo and the
save button becomes available again. No memory-only success is reported.
Open the queue to send or back up pending drafts; the app must be open for
reliable dispatch. Nothing guarantees data retention after site data deletion
or browser eviction. Further edits to a pin with a pending note are restricted
until that update syncs, as in RC8.6.

Tests: test_rc87_fast_save.py and test_rc87_photo_first.py replace historical
RC8.5/RC8.6 editor tests for the new journal. Chromium DOM tests use simulated
storage and API, including a never-responding IndexedDB. Test local save took
about 0.05-0.06 s in this environment, not a device performance benchmark.
RC6/RC7/RC8 server tests, RC8.1 API test and RC8.6 server photo-only test pass.
Live Android/iOS, browser storage, Vercel and Firebase deployment not verified.
