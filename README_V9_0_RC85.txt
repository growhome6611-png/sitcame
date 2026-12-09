SiteCam V9.0 RC8.5 - Save / local outbox hotfix
Update branch v8-internal only. Keep paths. Do not delete browser data, sign out
or change Firebase configuration. Server API version stays 9.0.0-rc.8.1.

Issue: RC8.4 disables Save while local image processing, outbox operations and
queue refresh complete. IndexedDB open/transactions could wait without a
limit; queue refresh was unnecessarily on the critical UI path. Exact cause
on the physical phone is not confirmed (no browser/Runtime Logs).

RC8.5 waits for confirmed local commit before closing the editor. Queue
rendering, notifications and network flush happen after releasing the editor.
If storage fails or times out, the editor retains its fields and photos and
shows an error near Save. Retrying identical content reuses operation ID in
the current editor; the server's existing operation idempotency and version
checks are unchanged. Different edits are not silently merged. No direct
server write fallback that could discard offline data. Storage open and each
transaction have an 8-second timeout; image processing has a 12-second limit;
lock acquisition has a 10-second limit; auth token retrieval 12 seconds. These
are per-stage limits, not a guaranteed total elapsed time. A suspended browser
can delay timers. Server sync remains asynchronous while the app runs.

If the current RC8.4 screen is stuck, copy the text if possible, then refresh
without clearing browsing data and inspect the pending queue and pin before
resaving. Existing confirmed local drafts and server data are retained.

Test: test_rc85_save.py uses actual editor code and DOM in Chromium with a
simulated IndexedDB adapter and network. It checks close on commit before API,
continued editing while network is pending, local failure, retry ID reuse,
render failure and timeout unlock. RC6/7/8/8.1, Drive, and classic note/camera
regressions passed locally. Live Firebase, real device IndexedDB and Vercel
not tested. After deployment, test saving an existing pin and a new pin,
with/without photos, offline then online, verify queue drains and another
member sees the changes. Do not promote to main until verified.
