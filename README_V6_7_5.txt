SiteCam v6.7.5 - compact report toolbar and shared PDF pin sync (Web/PWA)
- Use the same shared Drive folder and same original PDF on each device. Each account needs edit access and active OAuth connection through the Drive screen.
- Automatic polling every 10 seconds while page is visible; online/foreground triggers, manual sync icon. Actual latency depends on network and package size.
- Each pin is uploaded separately; each device updates its own stable file per pin. For the same pin the latest Drive server modification wins. Other pins are not overwritten.
- Handover ZIP is automatically updated per device and PDF (SC_Ban_giao_*_LATEST.zip), not a single shared authoritative snapshot. Live pin files are the source of truth.
- Incoming updates to a currently selected/edited pin wait until that pin is closed. Existing independent pin IDs are not matched by position or label. Deleting a whole pin is local only; it does not delete shared records. DXF not included in live sync.
- OAuth expiry requires reconnecting; no background OAuth popup. No live Drive end-to-end test has been performed.
- Deploy all files in this folder to existing GitHub/Vercel project; do not delete browser storage.
