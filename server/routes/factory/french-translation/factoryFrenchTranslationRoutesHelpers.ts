// Extracted from ./factoryFrenchTranslationRoutes.ts
import { z } from "zod";
import { emptyQuery, idParams, type RequestSchemas } from "../../../lib/validateRequest";

export function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

// clean() turns anything but a non-blank string into null.
const frenchText = z.string().nullable().optional();

export const productTranslationInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ nameFr: frenchText, descriptionFr: frenchText }),
} satisfies RequestSchemas;

export const categoryTranslationInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ nameFr: frenchText }),
} satisfies RequestSchemas;

// The client posts back the preview rows it marked ready.
export const importApplyRow = z.strictObject({
  articleCode: frenchText,
  nameFr: frenchText,
  categoryNameFr: frenchText,
  descriptionFr: frenchText,
  rowNumber: z.unknown().optional(), // sent by client/src/components/FactoryFrenchCatalogManager.tsx; not used
  productId: z.unknown().optional(), // sent by client/src/components/FactoryFrenchCatalogManager.tsx; not used
  categoryId: z.unknown().optional(), // sent by client/src/components/FactoryFrenchCatalogManager.tsx; not used
  status: z.unknown().optional(), // sent by client/src/components/FactoryFrenchCatalogManager.tsx; not used
});
