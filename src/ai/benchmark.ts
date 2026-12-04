import cases from "../../fixtures/note-benchmark.json";
import { infer } from "./firebase";
import { messageOf } from "../domain/model";
export async function benchmark(update: (n: number) => void) {
  const rows = [];
  for (const entry of cases) {
    try {
      const r = await infer(
        "note",
        "ONLY_ON_DEVICE",
        entry.note,
        null,
        () => {},
      );
      if (r.kind !== "note" || r.source !== "on_device")
        throw Error("SDK did not verify an on-device result.");
      const actual = Object.fromEntries(
        r.note.suggestions.map((s) => [s.field, s.value]),
      );
      const scores = Object.entries(entry.expected).map(([field, value]) => ({
        field,
        expected: value,
        actual: actual[field] ?? null,
        match: (actual[field] ?? null) === value,
      }));
      rows.push({
        id: entry.id,
        source: r.source,
        elapsedMs: r.elapsed,
        validated: true,
        scores,
      });
    } catch (e) {
      const message = messageOf(e);
      if (!/JSON|grounded/i.test(message)) throw e;
      rows.push({ id: entry.id, validated: false, error: message });
    }
    update(rows.length);
  }
  const scored = rows.flatMap((r) => r.scores ?? []);
  return {
    at: new Date().toISOString(),
    mode: "ONLY_ON_DEVICE",
    promptVersion: 1,
    synthetic: true,
    count: rows.length,
    validated: rows.filter((r) => r.validated).length,
    fieldsMatched: scored.filter((s) => s.match).length,
    fieldsScored: scored.length,
    unsupportedDates: scored.filter(
      (s) =>
        s.field.endsWith("Date") && s.expected === null && s.actual !== null,
    ).length,
    rows,
  };
}
