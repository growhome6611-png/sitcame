Sitecam V6.8.1 - persistent Drive OAuth (Vercel)
1. Google Cloud Console > Google Auth Platform > Clients > existing Web client.
Add Authorized redirect URI: https://YOUR-DOMAIN/api/drive-auth?action=callback
Use the same exact domain as the installed PWA (no trailing slash).
2. Vercel > Project > Settings > Environment Variables (Production):
GOOGLE_CLIENT_ID = existing Web client ID
GOOGLE_CLIENT_SECRET = existing Web client secret
SITECAM_BASE_URL = https://YOUR-DOMAIN
SITECAM_SESSION_SECRET = random secret at least 32 characters (openssl rand -hex 32)
Never commit secrets. Keep session secret stable across deployments.
3. Deploy all files including api/drive-auth.js. Open app and connect once.
The app uses authorization-code flow with PKCE and encrypted HttpOnly cookie (180 days,
renewed on refresh); access tokens remain in memory. No token is saved in localStorage.
Google may revoke/expire grants. External Testing refresh tokens commonly expire after 7 days.
Use suitable Google OAuth publishing/verification settings; full Drive is restricted scope.
No Google live test has been performed. Test on staging with real account before rollout.
