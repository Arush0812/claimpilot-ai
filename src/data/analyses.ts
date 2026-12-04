import { z } from "zod";
import { db, type WorkspaceDB } from "./db";
import { newId, isoNow } from "../domain/model";
import {
  noteSchema,
  proposalSchema,
  type Mode,
  type NoteResult,
  type PolicyResult,
} from "../ai/contracts";
export const analysisSchema = z.object({
  id: z.string(),
  kind: z.enum(["note", "policy"]),
  source: z.enum(["on_device", "in_cloud", "FIXTURE"]).nullable(),
  mode: z.enum([
    "ONLY_ON_DEVICE",
    "PREFER_ON_DEVICE",
    "ONLY_IN_CLOUD",
    "SIMULATED",
  ]),
  elapsed: z.number().nonnegative().nullable(),
  digest: z.string().length(64),
  at: z.iso.datetime(),
  promptVersion: z.literal(1),
  payload: z.union([noteSchema, proposalSchema]),
  acceptedAt: z.iso.datetime().nullable(),
});
export function analysisOperations(db: WorkspaceDB) {
  async function recordAnalysis(
    storeId: string,
    targetId: string,
    kind: "note" | "policy",
    text: string,
    payload: NoteResult | PolicyResult,
    mode: Mode | "SIMULATED",
    source: string | null,
    elapsed: number | null,
  ) {
    const digest = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    const id = newId(),
      entry = analysisSchema.parse({
        id,
        kind,
        mode,
        source,
        elapsed,
        digest,
        at: isoNow(),
        promptVersion: 1,
        payload,
        acceptedAt: null,
      }),
      key = storeId + "/analysis/" + targetId + "/" + id;
    await db.transaction("rw", [db.stores, db.settings], async () => {
      if (!(await db.stores.get(storeId)))
        throw Error("Workspace was removed.");
      await db.settings.add({ key, value: JSON.stringify(entry) });
    });
    return key;
  }
  async function markAnalysisReviewed(key: string) {
    const entry = await db.settings.get(key);
    if (!entry) throw Error("Analysis record is unavailable.");
    const a = analysisSchema.parse(JSON.parse(entry.value));
    await db.settings.put({
      key,
      value: JSON.stringify({ ...a, acceptedAt: isoNow() }),
    });
  }
  async function analysesFor(storeId: string, targetId: string) {
    const list = await db.settings
      .where("key")
      .startsWith(storeId + "/analysis/" + targetId + "/")
      .toArray();
    return list
      .map((e) => analysisSchema.parse(JSON.parse(e.value)))
      .sort((a, b) => b.at.localeCompare(a.at));
  }
  return { recordAnalysis, markAnalysisReviewed, analysesFor };
}
export const { recordAnalysis, markAnalysisReviewed, analysesFor } =
  analysisOperations(db);
