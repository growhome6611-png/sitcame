SiteCam Web v6.7.4

Fix Google OAuth Drive error 400 caused by previously granted YouTube scopes being merged into Drive authorization.
- Explicitly sets include_granted_scopes:false in both Drive OAuth token clients.
- Also sets include_granted_scopes:false on requestAccessToken calls.
- No YouTube scope is requested by SiteCam.
- Service worker cache bumped to v6.7.4.
