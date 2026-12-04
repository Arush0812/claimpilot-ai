# Account workspaces

Browser workspaces and the fictional sample store work without an account. A configured build adds Google sign-in for an online account workspace. The same Google account can open its claims, suppliers, approved policies, history, follow-ups and uploaded originals from another browser. App Check and consent still govern the existing Firebase AI Logic flows. Chrome handles model eligibility, download and initialization on each browser profile independently.

## Configure a free staging project

1. Create a dedicated [Supabase Free project](https://supabase.com/pricing). Run [the account migration](../supabase/migrations/202612040001_account_workspaces.sql) in its SQL Editor. The migration creates the private `claimpilot-evidence` bucket and account access policies.
2. For local validation, set the Supabase Auth Site URL to `http://127.0.0.1:5173/` and include that exact URL in Redirect URLs. If Vite reports a different port, either start it with `--port 5173 --strictPort` or explicitly allow the actual callback URL. For shared staging, use that staging origin and leave the production domain out until release approval.
3. Following [Supabase’s Google provider guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), create a Google OAuth Web application, allow the staging app origin and use the Supabase callback shown by the Google provider as the authorized redirect URI. If Google’s consent screen is in Testing, add the two Google accounts used for staging as test users. Enter the client ID and client secret inside the Supabase Google provider dashboard. Disable unused sign-in providers, including Email if enabled. Keep the secret in Supabase.
4. In the local `.env.local` set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_PUBLISHABLE_KEY` to the `sb_publishable_…` key. Both values are public browser configuration. Start `npm run dev -- --port 5173 --strictPort` and choose **Continue with Google**. Restart Vite after changing configuration.

## Copy and verify

In **Settings → Google account**, choose **Import a browser workspace** on the device that has the originals. Live browser workspaces can be copied. The sample stays in the browser. The local original remains available. Keep using the account copy for future changes across devices. An interrupted copy can be retried from the same browser workspace. The new account workspace appears after the file and record copy completes.

Verify with synthetic data before importing real records. Sign in with the same Google account in two fresh browser profiles, create a claim in the first, upload a test PDF and photo, then load or refresh the second profile. Open both originals and confirm the claim and history agree. Sign in with a different test account and confirm it has its own workspace list. Verify the model status on each profile independently. For account workspaces, use one active editor. Changes are read when opening the app, regaining focus, reconnecting or refreshing from Settings. Account writes require a connection, and stale writes are rejected. Free-tier storage limits show an error and browser workspaces remain available.

## Free plan limits

ClaimPilot permits five workspaces and 15 original attachments per account. One original can use up to 10 MiB. The project-wide limits are 60 workspaces and 75 reserved attachment slots, with up to 750 MiB reserved for original files. Persistent workspace data is limited to 1 MiB per workspace. These caps apply even when files are small. Supabase lists 1 GB of file storage and separate bandwidth limits on Free, and can pause inactive Free projects. Use **Settings → Delete account workspace** for intentional deletion. [Supabase Free plan details](https://supabase.com/pricing)
