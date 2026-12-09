SITECAM V9.0.1 - QUEUE RECOVERY HOTFIX
Base: V9.0.0. Deploy to v8-internal (Preview), NOT main yet.

Symptom: "signal is aborted without reason", pending count unchanged.
The previous outbox lock waited 10s and held the lock across a batch of
network requests. This is a plausible source of the displayed AbortError;
actual browser lock owners and Vercel runtime logs were not available.

Changes:
- Nonblocking Web Locks acquisition, same lock name as V9.0; no forced steal.
- One queued API request per lock, release between requests.
- Retry busy locks after 2s, temporary failures per operation after 5s to 60s.
  Other independent runnable operations can proceed. Preserve dependency of
  a note on the preceding photo, original operationId and server version checks.
- Verify acknowledgement before removing draft, report Vietnamese status.
- Keep localStorage keys, IndexedDB, Firebase schema, auth and existing server
  push notification path. No reset or automatic discard. Sync is foreground.
- Version 9.0.1, updated cache and internal.js/offline.js module URLs.

Before updating: open outbox on the same device and save backup JSON. Download
any unsent images if necessary. Older store may not be readable; backup then
may not include those rows. Do not clear site storage or sign out. Close other
SiteCam tabs/installed windows after backup; reload the remaining Preview
page after deployment and press Gui lai (Retry) if needed. Check queue count
and matching pins/photos on a second device. If queue stays busy, close all
other SiteCam instances on that device; never force-unlock a live request.
If HTTP errors persist, obtain Runtime Logs for POST /api/internal, without
sharing tokens or secrets. If conflicts exist, review rather than discard.

Tests: fast local save under stuck IDB; capture then note dependency; lock
contention and temporary 503 with independent item progress; same-ID retry and
duplicate acknowledgement; API cold start;
RC6/7/8 regression and old sync recovery. All local/mocked.
Native two-tab Web Locks test could not run: browser navigation was blocked.
No real Firebase/Vercel/mobile timing verification. API may still take up to
45s per request; push delivery remains synchronous on server. Do not merge
into main before pending count reaches zero and two-device tests pass.
