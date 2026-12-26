// Extracted from ./useFiscalPeriodTabState.tsx
import { z } from "zod";
import { panelsText } from "@/i18n/catalog/panels";

export const fiscalCloseSchema = z
  .object({
    periodStartDate: z.string().min(1, { error: () => panelsText("panels.startDateIsRequired") }),
    periodEndDate: z.string().min(1, { error: () => panelsText("panels.endDateIsRequired") }),
    retainedEarningsAccountId: z
      .string()
      .min(1, { error: () => panelsText("panels.retainedEarningsAccountIsRequired") }),
    notes: z.string().optional(),
  })
  .refine(
    (data) => {
      const start = new Date(data.periodStartDate);
      const end = new Date(data.periodEndDate);
      return start <= end;
    },
    {
      message: "Start date must be before or equal to end date",
      path: ["periodEndDate"],
    }
  );
