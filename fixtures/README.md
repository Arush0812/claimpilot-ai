# Synthetic demonstration fixtures

- `demo_data.json` is a **blueprint for seed transformation**, not guaranteed drop-in Dexie serialization. Convert and validate fields with Zod before storing.
- `supplier_policy.txt` is wholly fictional. Upload selected text only after real cloud consent; model should cite exact excerpts and ask user to approve extracted rules.
- `demo_invoice.pdf` is a fictional retail-to-supplier invoice that can fulfill supplier-invoice evidence for `case-1042` in local demo. It is not a genuine financial document.
- `demo_defect_photo.png` is a deliberately labeled schematic keyboard image (not a real defect photo). The retailer can upload it during demo to show evidence checklist behavior. It must be presented as a sample attachment.

Expected principal demo scenario: `CP-2026-1042` (K200 keyboard) initially lacks `defect_photo`, readiness is `needs_evidence`; attach and verify sample image to make it `documentation_ready` if all other requirements complete; generate packet, record **manual** external submission and supplier response. No AI success badge unless SDK actually ran.
