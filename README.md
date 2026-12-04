# ClaimPilot AI

ClaimPilot helps small electronics retailers prepare supplier warranty claims, verify evidence and track credits or replacements through fulfillment. The dashboard separates potential claim value from confirmed supplier credit. Anyone can try the fictional sample store in a browser workspace. A configured deployment also offers Google sign-in for cross-device access.

[Open ClaimPilot AI](https://claimpilot-ai-2f114.web.app) · [Run it locally](#run-locally) · [Account setup](docs/ACCOUNT_WORKSPACES.md)

![ClaimPilot dashboard with fictional TechZone sample records](docs/screenshots/sample-dashboard-1440.png)

## Try the sample store

Open the [hosted ClaimPilot demo](https://claimpilot-ai-2f114.web.app) in Chrome, choose **Explore sample store**, and open **Keyboard K200**. The walkthrough below uses fictional data and requires no account.

1. In **AI review**, keep **Local only**, initialize the model if needed, and click **Analyze note** once Chrome reports the model is available. A successful local run shows `ON_DEVICE`. Review the quoted suggestions before selecting fields to apply.
2. Select **Hybrid** and analyze the same sample note. Review the exact text in the consent dialog. With the supported local model available, the observed route can be `ON_DEVICE`. In a browser where local inference is unavailable, a successful cloud fallback shows `IN_CLOUD`. App Check and cloud quota apply. The app also offers a labeled simulated example for reviewing the UI without calling a model.
3. Open **Evidence**, download the sample defect photo, attach it under **Defect photo**, and click **Verify file**. The checklist should show **Documentation ready for review**. Open **Claim packet** and export the draft PDF.
4. In **History**, record **Ready to prepare**, **Submitted** using `Demo supplier portal`, then **Approved · pending fulfillment**. Resolve the claim with a fictional actual credit of ₹950. **Analytics** should show confirmed sample credit rising from ₹600 to ₹1,550 after fulfillment.

For a separate cloud example, open **Suppliers → Aster Distribution → New version → Propose rules using cloud AI**. After consent, review the quoted proposals against the fictional policy. Saving an approved policy version requires a separate human review.

## Run locally

Use Node.js 24.12 or later to match Firebase's declared Node engine. From the project root:

```sh
npm ci
npm run dev
```

Open the printed local URL and choose **Explore sample store**. The sample works without a Firebase account. Every sample case, supplier and currency value is fictional.

1. Open **Keyboard K200**, case **CP-2026-1042**. In **Evidence**, download the sample defect photo, attach it under **Defect photo**, and verify it. The checklist should read **Documentation ready for review**.
2. In **Claim packet**, review the cover letter and export the PDF. The PDF lists the files to send separately with the packet.
3. In **History**, record **Ready to prepare**, then a fictional external submission, a supplier approval and finally the actual fictional credit of ₹950. In **Analytics**, confirmed sample credit should move from ₹600 to ₹1,550 on fulfillment.
4. Use **Set up my store** to start with your own data. Add a supplier and approve its policy before preparing claims. Switch stores or reset the sample in **Settings**.

## Firebase AI Logic and Chrome

The runtime calls `firebase/ai`. **Local only** uses `ONLY_ON_DEVICE` for short return notes. **Hybrid** uses `PREFER_ON_DEVICE` after you approve the exact prompt, allowing cloud fallback. The supplier policy editor runs `ONLY_IN_CLOUD` after consent. The UI displays the actual SDK inference source when the SDK provides it. The sample button is explicitly simulated. Suggestions require retailer review.

To enable AI in your own deployment, register a Web app in Firebase, enable Firebase AI Logic and enforce App Check using reCAPTCHA Enterprise. Copy `.env.example` to `.env.local` and fill in the public Firebase configuration and reCAPTCHA site key. Confirm your project's model availability and quotas before calling the cloud model. The app adds a browser limit of three cloud-capable attempts per day. [Firebase AI Logic setup](https://firebase.google.com/docs/ai-logic/get-started) · [Chrome hybrid setup](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) · [App Check](https://firebase.google.com/docs/ai-logic/app-check)

The implementation is in [src/ai/firebase.ts](src/ai/firebase.ts) and the user-facing consent and review flow is in [src/ui/Inference.tsx](src/ui/Inference.tsx). On-device and cloud SDK results have both been observed. The exact Chrome Nano revision has yet to be independently confirmed.

## Data and privacy

IndexedDB stores browser workspace records and evidence in the current browser profile. Account workspaces store records in Supabase Postgres and originals in a private Supabase Storage bucket. Importing a browser workspace is an explicit copy. See the [Google sign-in and account workspace setup](docs/ACCOUNT_WORKSPACES.md) for configuration and limits.

Local-only inference keeps the prompt on-device. Cloud and hybrid requests transmit the displayed text with per-request consent. Chrome manages its on-device model independently on each eligible device. The retailer submits claims externally. Browser storage can be cleared or evicted. JSON backups contain unencrypted records and attachment metadata. Keep original evidence separately. PDF amounts use ISO currency codes.

Commit only the placeholder `.env.example`. Values prefixed with `VITE_` are visible in the browser bundle. Keep OAuth client secrets in the Supabase provider settings and keep service credentials and App Check debug tokens outside the repository.

```mermaid
flowchart LR
  UI[React workspace] -->|Browser workspace| DB[(IndexedDB)]
  UI -->|Google account workspace| Account[(Supabase Postgres and private Storage)]
  UI --> Rules[Deterministic readiness and workflow]
  UI --> PDF[Local PDF export]
  UI --> SDK[Firebase AI Logic SDK]
  SDK --> Nano[Chrome Gemini Nano]
  SDK -->|Per-request consent and App Check| Cloud[Cloud Gemini]
```

## Checks and release

```sh
npm run typecheck
npm run lint
npm test
npm run test:coverage
npm run build
npm run test:e2e
npm run check:security
npm audit
```

Playwright uses installed Chrome on the expected Windows path. Set `CLAIMPILOT_CHROME_PATH` on other installations or run `npx playwright install chromium`. Run browser tests with Firebase environment variables unset so the no-config test exercises the expected path. Use `npm run preview -- --port 4173` to serve the production build. See the [Apache 2.0 license](LICENSE) and [third-party notices](NOTICE.md).
