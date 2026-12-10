SiteCam V9.1.10-R1 - Excel validation hotfix
Base: V9.1.10. Replace the four application files at repository root.
Shows validation errors inside the admin dialog, reports progress and timeouts, rejects duplicate rows with both row numbers, accepts a case-insensitive project match only when unique (exact match preferred).
Does not change Firebase rules, server API, credentials or existing project data. Deploy preview and test before merging. Reload app after deployment.
Tested actual XLSX in Chromium with mocked project catalogue; not tested with live Firebase.
