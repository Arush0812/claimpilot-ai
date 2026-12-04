const env = import.meta.env;
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
};
export const siteKey = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
export const configured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  firebaseConfig.appId &&
  siteKey,
);
export const cloudModel =
  env.VITE_CLOUD_GEMINI_MODEL || "gemini-3.5-flash-lite";
export const fixturesEnabled = env.VITE_ENABLE_DEMO_FIXTURES !== "false";
export function modelAvailability() {
  return (
    (
      globalThis as typeof globalThis & {
        LanguageModel?: { availability(): Promise<string> };
      }
    ).LanguageModel?.availability() ?? Promise.resolve("unavailable")
  );
}
