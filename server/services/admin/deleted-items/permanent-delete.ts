import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

export type DeletedItemRow = { id: AnyPgColumn; companyId: AnyPgColumn | null; deletedAt: AnyPgColumn };

/** Shared with the dependent-record registration of the same path. */
export const permanentDeleteInput = {
  // permanentDeleteStep parses the id itself (parseInt + isNaN).
  params: z.strictObject({ type: stringParam, id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
