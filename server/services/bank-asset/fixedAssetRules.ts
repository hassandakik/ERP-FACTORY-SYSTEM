import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../lib/validateRequest";

export const FIXED_ASSET_HAS_OPENING_CODE = "FIXED_ASSET_HAS_OPENING" as const;
export const FIXED_ASSET_HAS_OPENING_MESSAGE =
  "This fixed asset has an opening balance, so it cannot be deleted. Move the balance with a journal first.";
export const FIXED_ASSET_HAS_ENTRIES_CODE = "FIXED_ASSET_HAS_ENTRIES" as const;
export const FIXED_ASSET_HAS_ENTRIES_MESSAGE =
  "This fixed asset has voucher lines, so it cannot be deleted. Deactivate it instead.";

export const deleteFixedAssetInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
// Multipart: the file is read by multer; the parse step takes no form fields.
export const poImportParseInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
