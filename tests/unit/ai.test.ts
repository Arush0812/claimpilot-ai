import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  aiError,
  assertRequest,
  promptFor,
  verifyNote,
  verifyPolicy,
  type Mode,
} from "../../src/ai/contracts";
import { sampleExtraction } from "../../src/ai/fixture";
import { db } from "../../src/data/db";
const sdk = vi.hoisted(() => ({
  generate: vi.fn(),
  initialize: vi.fn(),
  model: vi.fn(),
  check: vi.fn(),
}));
vi.mock("../../src/ai/config", () => ({
  configured: true,
  cloudModel: "test-model",
  firebaseConfig: {},
  siteKey: "test",
}));
vi.mock("firebase/app", () => ({
  initializeApp: () => ({}),
  getApps: () => [],
}));
vi.mock("firebase/app-check", () => ({
  initializeAppCheck: sdk.check,
  ReCaptchaEnterpriseProvider: class {},
}));
vi.mock("firebase/ai", async (original) => ({
  ...(await original<typeof import("firebase/ai")>()),
  getAI: () => ({}),
  getGenerativeModel: sdk.model,
}));
import { infer, makeParams } from "../../src/ai/firebase";
const note = "Keyboard K200. Serial KB-20482.",
  valid = {
    suggestions: [
      { field: "serialNumber", value: "KB-20482", quote: "Serial KB-20482." },
    ],
    questions: [],
  };
beforeEach(async () => {
  vi.clearAllMocks();
  sdk.initialize.mockResolvedValue(undefined);
  await db.settings.clear();
  vi.stubGlobal("navigator", { onLine: true });
  sdk.model.mockReturnValue({
    initializeDeviceModel: sdk.initialize,
    generateContent: sdk.generate,
  });
});
describe("untrusted model output", () => {
  it.each([
    "invalid",
    JSON.stringify({ ...valid, approval: true }),
    JSON.stringify({
      ...valid,
      suggestions: [
        { field: "serialNumber", value: "99", quote: "Serial KB-20482." },
      ],
    }),
    JSON.stringify({
      ...valid,
      suggestions: [
        {
          field: "supplierPurchaseDate",
          value: "last month",
          quote: "last month",
        },
      ],
    }),
    JSON.stringify({
      ...valid,
      suggestions: [
        { field: "serialNumber", value: "<b>x</b>", quote: "<b>x</b>" },
      ],
    }),
  ])("rejects malformed or unsupported fields", (raw) =>
    expect(() => verifyNote(raw, note + " last month <b>x</b>")).toThrow(),
  );
  it("checks policy quotation and fixture provenance", () => {
    expect(() =>
      verifyPolicy(
        JSON.stringify({
          rules: [{ key: "window", detail: "30 days", quote: "made up" }],
          questions: [],
        }),
        note,
      ),
    ).toThrow();
    expect(sampleExtraction(note).source).toBe("FIXTURE");
  });
  it("requires exact current prompt for hybrid and cloud", () => {
    for (const mode of ["PREFER_ON_DEVICE", "ONLY_IN_CLOUD"] as Mode[])
      expect(() =>
        assertRequest("note", mode, note, promptFor("note", note + " edited")),
      ).toThrow(/consent/);
  });
});
describe("Firebase adapter using mocked SDK responses", () => {
  it.each(["ONLY_ON_DEVICE", "PREFER_ON_DEVICE", "ONLY_IN_CLOUD"] as Mode[])(
    "passes explicit mode %s and reports the SDK value",
    async (mode) => {
      const kind = mode === "ONLY_IN_CLOUD" ? "policy" : "note",
        source = mode === "ONLY_ON_DEVICE" ? "on_device" : "in_cloud";
      sdk.generate.mockResolvedValue({
        response: {
          inferenceSource: source,
          text: () =>
            JSON.stringify(
              kind === "policy" ? { rules: [], questions: [] } : valid,
            ),
        },
      });
      const r = await infer(
        kind,
        mode,
        note,
        mode === "ONLY_ON_DEVICE" ? null : promptFor(kind, note),
        () => {},
      );
      expect(r.source).toBe(source);
      expect(sdk.model.mock.calls[0][1]).toEqual(makeParams(kind, mode));
      expect(sdk.model.mock.calls[0][1].mode).toBe(mode.toLowerCase());
      expect(sdk.initialize).toHaveBeenCalledTimes(
        mode === "ONLY_IN_CLOUD" ? 0 : 1,
      );
      expect(sdk.generate).toHaveBeenCalledTimes(1);
    },
  );
  it("does not create a model after declined consent or expose an inferred source", async () => {
    await expect(
      infer("policy", "ONLY_IN_CLOUD", note, null, () => {}),
    ).rejects.toThrow(/consent/);
    expect(sdk.model).not.toHaveBeenCalled();
    sdk.generate.mockResolvedValue({
      response: { text: () => JSON.stringify(valid) },
    });
    expect(
      (await infer("note", "ONLY_ON_DEVICE", note, null, () => {})).source,
    ).toBe(null);
  });
  it.each(["403 App Check invalid", "429 quota exceeded", "Invalid AI JSON"])(
    "one failed generation, no retry for %s",
    async (msg) => {
      sdk.generate.mockRejectedValue(Error(msg));
      await expect(
        infer(
          "policy",
          "ONLY_IN_CLOUD",
          note,
          promptFor("policy", note),
          () => {},
        ),
      ).rejects.toThrow(aiError(Error(msg)));
      expect(sdk.generate).toHaveBeenCalledTimes(1);
    },
  );
  it("does not fall back to cloud after local malformed output", async () => {
    sdk.generate.mockResolvedValue({
      response: { inferenceSource: "on_device", text: () => "garbage" },
    });
    await expect(
      infer("note", "ONLY_ON_DEVICE", note, null, () => {}),
    ).rejects.toThrow(/JSON/);
    expect(sdk.model).toHaveBeenCalledTimes(1);
    expect(sdk.model.mock.calls[0][1]).not.toHaveProperty("inCloudParams");
  });
});
