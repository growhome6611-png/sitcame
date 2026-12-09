SiteCam V9.0 RC8.4 - Classic camera stamp for Firebase pins
Update branch v8-internal only. Keep all paths. No data reset, no Firebase
rules/config/schema/API change. Server release remains 9.0.0-rc.8.1.
Both the drawing sheet in the main camera and direct internal.html now use
index.html's original camera and buildPhotoCanvas. The direct page opens an
on-demand same-origin camera iframe and checks the current draft and session
before accepting its JPEG. No fallback to the obsolete fixed-format camera.
The original field flags, logo, style, font, position and custom fields are
preserved. Project title is taken from the selected pin; area/supervisor/work/
contractor/note use the configured value, or pin context when blank/unset.
A pin number is required in the upper-right, default red with white outline.
Its size/color/style are adjustable separately from the normal camera marker.
The number and enable toggle are locked in pin mode to avoid misidentification.
Existing numbers match the page order at capture time; an unsaved new pin
uses the provisional next page number. Concurrent changes or deletions may
change the page ordinal later; no permanent numbering migration is included.
Tap the watermark or the explicit gear/Dau button to open the original full
settings. Return to the pin editor after capturing; save using the existing
Firebase workflow. Gallery import remains unchanged and is not re-stamped.
Local Chromium test uses the real canvas renderer and original settings with a
synthetic frame and a simulated plan, not a live camera or Firebase. Portrait
and landscape, red pixels in upper right, settings controls, returning the
Blob and preservation of ordinary camera preferences passed. Node RC6/RC7/
RC8/RC8.1 and sync recovery passed. Browser policy blocked HTTP test navigation;
standalone iframe, real camera permissions, Vercel and physical phones require
verification on the preview deployment. API version is intentionally unchanged.
