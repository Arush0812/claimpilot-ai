import { verifyNote } from "./contracts";
export function sampleExtraction(note: string) {
  const quote = "Serial KB-20482.";
  if (!note.includes(quote))
    throw Error("This sample requires the original K200 keyboard note.");
  return {
    source: "FIXTURE" as const,
    note: verifyNote(
      JSON.stringify({
        suggestions: [{ field: "serialNumber", value: "KB-20482", quote }],
        questions: ["Which defect photo will accompany this packet?"],
      }),
      note,
    ),
  };
}
