SiteCam V9.0.4 - Compact pin labels
- Keep full pinCode, Firebase registry, UUID, delete and restore logic unchanged.
- A deterministic 1-2 letter suffix (702 possible values) is derived from the full code. Map shows suffix only for duplicate numbers, camera and reports use compact labels for new photos to avoid changing the stamp after sync. Existing JPEG files are not modified.
- Rare compact-label collisions are marked ! on map; full code is available in title/tooltip of list; export is stopped for those ambiguous labels. No guarantee of unique 1-2 letters offline; full internal codes remain authoritative.
- Pin marker size 36-80 px, ordinary camera marker unchanged.
- Deploy preview first; do not clear storage.
