import type { SQL } from "drizzle-orm";
import { db } from "../../../db";
import { factorySheets } from "@shared/schema";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

// No client page calls these routes today.
export const createSheetInput = {
  query: emptyQuery,
  body: z.strictObject({ name: z.string().nullable().optional() }),
} satisfies RequestSchemas;

// columns/rows are the spreadsheet grid, stored verbatim as JSON; both the
// legacy (plain string/primitive) and current ({ id, label } / { value, link })
// cell formats are read back by getColLabel/getCellRawValue.
export const updateSheetInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({
    name: z.string().optional(),
    columns: z.array(z.unknown()).optional(),
    rows: z.array(z.unknown()).optional(),
  }),
} satisfies RequestSchemas;

export function sheetList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select()
        .from(factorySheets)
        .where(scope)
        .orderBy(asc(factorySheets.orderIndex), asc(factorySheets.id))
        .limit(limit)
        .offset(offset),
    count: () => db.$count(factorySheets, scope),
  };
}
