// Extracted from ./with-entries.ts
import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";
import {
  entryCurrencyFields,
  optionalNumeric,
  optionalText,
  replacementEntryFields,
} from "../voucherWriteInputSchemas";
import { vouchers } from "@shared/schema";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";

/** The columns a voucher edit may set, checked against the vouchers table. */
export type VoucherUpdate = PgUpdateSetSource<typeof vouchers>;

/** Header and full line replacement; the id is parsed with parseInt. */
export const updateVoucherWithEntriesInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    voucher: z
      .strictObject({
        voucherType: optionalText,
        voucherDate: optionalText,
        description: optionalText,
        optional: z.boolean().optional(),
        locationId: optionalNumeric,
        currency: optionalText,
        exchangeRate: optionalNumeric,
      })
      .optional(),
    entries: z.array(z.strictObject({ ...replacementEntryFields, ...entryCurrencyFields })).optional(),
    // The editVersion the edit was made against; absent from older clients.
    expectedVersion: z.string().optional(),
  }),
} satisfies RequestSchemas;
