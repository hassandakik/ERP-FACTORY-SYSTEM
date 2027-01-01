import { z } from "zod";
import { toIsoLocalDate } from "@/lib/format/dates";
import type { DialogMode, SourceSelection, SourceType } from "./CreateMixBatchDialogTypes";

/** What the create / top-up mix batch dialog holds while it is filled in. */
export const mixBatchSchema = z.object({
  mode: z.custom<DialogMode>(),
  targetBatchId: z.string(),
  selectedSources: z.custom<SourceSelection[]>(),
  addSourceType: z.custom<SourceType>(),
  selectedSourceId: z.string(),
  weightInput: z.string(),
  batchName: z.string(),
  notes: z.string(),
  batchDate: z.string(),
});

export const newMixBatch = (): z.input<typeof mixBatchSchema> => ({
  mode: "new",
  targetBatchId: "",
  selectedSources: [],
  addSourceType: "supplier",
  selectedSourceId: "",
  weightInput: "",
  batchName: "",
  notes: "",
  batchDate: toIsoLocalDate(new Date()),
});
