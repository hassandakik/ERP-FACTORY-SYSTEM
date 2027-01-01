import { z } from "zod";

/** The two intercompany questions the notification center asks. */
export const approveSchema = z.object({ selectedAccountId: z.string() });
export const dismissSchema = z.object({ dismissNote: z.string() });
