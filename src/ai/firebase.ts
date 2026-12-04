import { initializeApp, getApps } from "firebase/app";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from "firebase/app-check";
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  Schema,
  type AI,
} from "firebase/ai";
import { db } from "../data/db";
import { localDay } from "../domain/model";
import { configured, cloudModel, firebaseConfig, siteKey } from "./config";
import {
  aiError,
  assertRequest,
  fields,
  promptFor,
  ruleKeys,
  verifyNote,
  verifyPolicy,
  type Mode,
  type Purpose,
} from "./contracts";
let service: AI | undefined;
function client() {
  if (service) return service;
  if (!configured)
    throw Error(
      "Firebase and App Check are not configured. Continue manually or configure the public web settings.",
    );
  const app =
    getApps().find((a) => a.name === "claimpilot") ??
    initializeApp(firebaseConfig, "claimpilot");
  if (
    import.meta.env.DEV &&
    import.meta.env.VITE_LOCAL_APPCHECK_DEBUG === "true" &&
    ["127.0.0.1", "localhost"].includes(location.hostname)
  )
    Object.assign(self, { FIREBASE_APPCHECK_DEBUG_TOKEN: true });
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  service = getAI(app, { backend: new GoogleAIBackend() });
  return service;
}
export function makeParams(kind: Purpose, mode: Mode) {
  const s = () => Schema.string(),
    strs = Schema.array({ items: s() });
  const result =
    kind === "note"
      ? Schema.object({
          properties: {
            suggestions: Schema.array({
              items: Schema.object({
                properties: {
                  field: Schema.enumString({ enum: [...fields] }),
                  value: s(),
                  quote: s(),
                },
              }),
            }),
            questions: strs,
          },
        })
      : Schema.object({
          properties: {
            rules: Schema.array({
              items: Schema.object({
                properties: {
                  key: Schema.enumString({ enum: [...ruleKeys] }),
                  detail: s(),
                  quote: s(),
                },
              }),
            }),
            questions: strs,
          },
        });
  return {
    mode: InferenceMode[mode],
    ...(mode !== "ONLY_IN_CLOUD"
      ? { onDeviceParams: { promptOptions: { responseConstraint: result } } }
      : {}),
    ...(mode !== "ONLY_ON_DEVICE"
      ? {
          inCloudParams: {
            model: cloudModel,
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: result,
            },
          },
        }
      : {}),
  };
}
function model(kind: Purpose, mode: Mode) {
  return getGenerativeModel(client(), makeParams(kind, mode), {
    timeout: 90000,
  });
}
export const diagnostics = () => ({ appCheckInitialized: !!service });
export async function initializeLocal(progress: (n: number) => void) {
  try {
    await model("note", "ONLY_ON_DEVICE").initializeDeviceModel(progress);
  } catch (e) {
    throw Error(aiError(e));
  }
}
export async function reserveCloudAttempt() {
  const key = "cloud/" + localDay();
  await db.transaction("rw", db.settings, async () => {
    const used = Number((await db.settings.get(key))?.value || 0);
    if (used >= 3)
      throw Error("Browser daily limit reached. Continue manually.");
    await db.settings.put({ key, value: String(used + 1) });
  });
}
export async function infer(
  kind: Purpose,
  mode: Mode,
  text: string,
  consent: string | null,
  progress: (n: number) => void,
) {
  assertRequest(kind, mode, text, consent);
  try {
    const m = model(kind, mode);
    if (mode !== "ONLY_ON_DEVICE") {
      if (!navigator.onLine) throw Error("Offline");
      await reserveCloudAttempt();
    }
    const start = performance.now();
    if (mode === "ONLY_ON_DEVICE") await m.initializeDeviceModel(progress);
    if (mode === "PREFER_ON_DEVICE")
      void m.initializeDeviceModel(progress).catch(() => {
        /* The SDK decides the consented hybrid route. */
      });
    const result = await m.generateContent(promptFor(kind, text));
    const source = result.response.inferenceSource ?? null,
      elapsed = Math.round(performance.now() - start);
    const raw = result.response.text();
    const output =
      kind === "note"
        ? ({ kind, note: verifyNote(raw, text) } as const)
        : ({ kind, policy: verifyPolicy(raw, text) } as const);
    await db.settings.put({
      key: "lastInference",
      value: JSON.stringify({
        source,
        elapsed,
        mode,
        at: new Date().toISOString(),
        valid: true,
      }),
    });
    return { ...output, source, elapsed };
  } catch (e) {
    const message = aiError(e);
    await db.settings.put({ key: "lastAIError", value: message });
    throw Error(message);
  }
}
