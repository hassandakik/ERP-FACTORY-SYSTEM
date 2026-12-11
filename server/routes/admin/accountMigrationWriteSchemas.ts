import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

// positiveInt()/idArray() run Number(...) on each id and keep their own 400
// answers; client/src/pages/account-migration/useAccountMigrationState.ts sends parseInt(...),
// which is null in JSON when nothing is selected.
const looseId = z.union([z.number(), z.string()]);
const looseCompanyId = looseId.nullable().optional();

export const executeAccountMigrationInput = {
  query: emptyQuery,
  body: z.strictObject({
    accountIds: z.array(looseId.nullable()).optional(),
    srcCompanyId: looseCompanyId,
    destCompanyId: looseCompanyId,
    expectedFreightHandoverDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
} satisfies RequestSchemas;

// Shared by the three registrations of the undo path (round-trip, safe undo,
// legacy import-export undo).
export const undoAccountMigrationInput = {
  query: emptyQuery,
  body: z.strictObject({
    accounts: z
      .array(
        z.strictObject({
          accountId: looseId.nullable().optional(),
          originalCode: z.string().nullable().optional(),
          // The execute response's account rows carry these too; callers that
          // pass them back unchanged (tests/account-migration-routes.test.ts)
          // keep working. Not used.
          accountName: z.unknown().optional(),
          finalCode: z.unknown().optional(),
          entryCount: z.unknown().optional(),
          wasRenamed: z.unknown().optional(),
        })
      )
      .optional(),
    movedVoucherIds: z.array(looseId.nullable()).nullable().optional(),
    srcCompanyId: looseCompanyId,
    destCompanyId: looseCompanyId,
  }),
} satisfies RequestSchemas;

const companyId = z.number().int().positive().safe();

// Statement handover: one account at a time, reviewed preview digest required
// to post (see services/accounting/accountMigration/statementHandover*.ts).
export const previewStatementHandoverInput = {
  query: emptyQuery,
  body: z.strictObject({ srcCompanyId: companyId, destCompanyId: companyId, accountId: companyId }),
} satisfies RequestSchemas;

export const executeStatementHandoverInput = {
  query: emptyQuery,
  body: z.strictObject({
    srcCompanyId: companyId,
    destCompanyId: companyId,
    accountId: companyId,
    expectedDigest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
} satisfies RequestSchemas;

export const listStatementHandoversInput = {
  query: z.strictObject({
    srcCompanyId: z.coerce.number().int().positive(),
    destCompanyId: z.coerce.number().int().positive(),
  }),
} satisfies RequestSchemas;

const freightAmount = z.string().regex(/^\d{1,13}(\.\d{1,2})?$/);
export const previewLegacyFreightAdjustmentInput = {
  query: emptyQuery,
  body: z.strictObject({
    poCompanyId: companyId,
    propertiesCompanyId: companyId,
    poId: companyId,
    freightAfter: freightAmount,
  }),
} satisfies RequestSchemas;

export const executeLegacyFreightAdjustmentInput = {
  query: emptyQuery,
  body: z.strictObject({
    poCompanyId: companyId,
    propertiesCompanyId: companyId,
    poId: companyId,
    freightAfter: freightAmount,
    expectedDigest: z.string().regex(/^[a-f0-9]{64}$/),
    reason: z.string().trim().min(5).max(500),
    documentEvidence: z.string().trim().min(5).max(500),
  }),
} satisfies RequestSchemas;
