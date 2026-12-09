SiteCam V9.0 RC8.2 - Classic note entry
Upload PATCH to v8-internal only. Keep file paths. Do not clear browser data.
RC8.2 is a UI-only update over RC8.1; /api/internal still reports 9.0.0-rc.8.1.
Tap pin, then note preview. Classic entry: type, description, contractor, repeats,
repair days, A/B/C/D severity, state. Details opens existing full editor with
same unsaved values, photos, management and history. Save uses existing offline
queue and Firebase sync. New pin defaults to 1 repeat, 1 day, A; existing pin
values are not defaulted. Editing days computes deadline from discovery date
(createdAt in Vietnam timezone), or today for new pins. Existing deadline is
preserved until repair days are edited. Enter moves to next text/number field;
Shift+Enter inserts newline; IME composition is respected. The compact dialog
tracks visual viewport and keeps save/cancel outside the scrollable body.
Tested isolated real HTML/CSS/JS in Chromium at mobile width and simulated
keyboard height; RC6, RC7, RC8, RC8.1 Node regression tests pass. Actual mobile
keyboard, Vercel deployment and live Firebase not tested. No backend change.
The classic app's auxiliary translation tools are not moved to this dialog.
