// Extracted from ./factoryArabicTranslationRoutes.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

// Multipart form fields (client/src/components/FactoryArabicTranslationActions.tsx createFormData).
export const workbookPreviewInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ mode: z.string().optional() })]),
} satisfies RequestSchemas;

export const workbookApplyInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ mode: z.string().optional(), previewToken: z.string().optional() })]),
} satisfies RequestSchemas;
