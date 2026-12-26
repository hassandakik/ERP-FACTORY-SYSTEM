import { z } from "zod";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { toIsoLocalDate } from "@/lib/format/dates";

export interface WasteEntryPayload {
  date: string;
  kgWaste: number;
  wasteType?: string;
  reason?: string;
  mixBatchId?: number;
  supplierId?: number;
  containerId?: number;
}

export const NO_WASTE_TYPE = "__none__";

const wasteEntrySchema = z.object({
  date: z.string(),
  kg: z.string(),
  wasteType: z.string(),
  reason: z.string(),
  mixBatchId: z.string(),
  supplierId: z.string(),
  containerId: z.string(),
});
type WasteEntryValues = z.infer<typeof wasteEntrySchema>;

const emptyEntry = (): WasteEntryValues => ({
  date: toIsoLocalDate(new Date()),
  kg: "",
  wasteType: NO_WASTE_TYPE,
  reason: "",
  mixBatchId: "",
  supplierId: "",
  containerId: "",
});

export function wasteEntryPayload(values: WasteEntryValues): WasteEntryPayload {
  const entry: WasteEntryPayload = { date: values.date, kgWaste: parseFloat(values.kg) };
  if (values.wasteType !== NO_WASTE_TYPE) entry.wasteType = values.wasteType;
  if (values.reason.trim()) entry.reason = values.reason.trim();
  if (values.mixBatchId) entry.mixBatchId = parseInt(values.mixBatchId, 10);
  if (values.supplierId) entry.supplierId = parseInt(values.supplierId, 10);
  if (values.containerId) entry.containerId = parseInt(values.containerId, 10);
  return entry;
}

/** What is typed in the "add waste" dialog, kept until it is saved. */
export function useWasteEntryForm() {
  const form = useFormDialogForm(wasteEntrySchema, emptyEntry());
  return { form, reset: () => form.reset(emptyEntry()) };
}
