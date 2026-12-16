// Extracted from ./useFiscalPeriodTabState.tsx
import { z } from "zod";

export const fiscalCloseSchema = z
  .object({
    periodStartDate: z.string().min(1, "Start date is required"),
    periodEndDate: z.string().min(1, "End date is required"),
    retainedEarningsAccountId: z.string().min(1, "Retained earnings account is required"),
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
