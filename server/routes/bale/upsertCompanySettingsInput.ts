// Extracted from ./registerBaleReprintAndSettingsRoutes.ts
import { insertCompanySettingsSchema } from "@shared/schema";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

// The handler still runs insertCompanySettingsSchema after resolving companyId
// (the session company; another or non-canonical id is answered 404).
export const upsertCompanySettingsInput = {
  query: emptyQuery,
  body: insertCompanySettingsSchema
    .omit({ companyId: true })
    .extend({ companyId: z.union([z.number(), z.string()]).nullable().optional() })
    .strict(),
} satisfies RequestSchemas;
