import { z } from "zod";

import { numberText } from "@/components/form-dialog/formSchemas";

/** What the "Edit Daybook Entry" form holds; the server checks the date and the closed periods. */
export const daybookEntryEditSchema = z.object({
  description: z.string(),
  txDate: z.string(),
  amountCurrency: numberText({ optional: true }),
  amountUsd: numberText({ optional: true }),
});

export type DaybookEntryEdit = z.infer<typeof daybookEntryEditSchema>;
