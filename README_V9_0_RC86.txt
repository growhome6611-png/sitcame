SiteCam V9.0 RC8.6 - Photo first, classic pin workflow

Deploy all patch files together on v8-internal, not main. Both api/internal.js
and internal_core.cjs are required for empty-description photo-only creation.
No Firebase configuration/rules change, no reset or browser data deletion.

Workflow: hold/select map point, tap camera for a new pin, take picture. The
same RC8.4 camera supplies the stamped JPEG. SiteCam durably commits the
photo-only operation to the local outbox, closes the editor, and schedules
upload. No description/category is needed at this stage. A pending photo pin
can be opened from the map and the classic Note action edited. The first note
update may queue behind the creation at version 1, with an explicit operation
 dependency. While two updates for that pin are pending, further editing is
blocked until the queue clears. If a predecessor is blocked, the dependent
update waits rather than being sent out of order. A user cannot discard the
predecessor before discarding its dependent note. Backup preserves the link.
On a local save failure the editor reopens with photo and retry button. Cancel
before taking a photo discards the unsaved new marker.

The existing editor / save confirmation remains for captures from existing
pins and for images selected through the detailed editor. The photo-only
record is open and blank until a note is saved. Push notification for a new
issue is deferred until description is supplied. Photo-only pins may still
appear as open pins in lists/reports. The existing JPEG thumbnail size limit,
page-local/provisional numbering and offline access rules remain unchanged.
No confirmed delivery or real-device speed benchmark. No production deploy.

Tests: test_rc86_photo_first.py (actual UI module with mock storage/network/
camera callback), test_rc86_photo_first.cjs (server core validation),
test_rc85_save.py, test_rc84_camera.py, test_internal_rc6/7/8/81.cjs.
Manual: new pin -> capture -> no note modal -> visible pin -> tap Note -> save;
repeat with slow network and check queue, then another device after sync.
Verify full camera and API behavior on Vercel Preview before production.
