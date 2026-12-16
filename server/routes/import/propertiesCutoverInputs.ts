import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

import { TEST_CUTOVER_CONFIRMATION } from "../../services/intercompany/propertiesTestCutoverAuthority";
import { CREDIT_HANDOVER_CONFIRMATION } from "../../services/intercompany/properties-credit-handover/propertiesCreditHandover";

export const id = z.number().int().positive().max(2147483647);
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const mappingInput = {
  query: emptyQuery,
  body: z.strictObject({
    erpCompanyId: id,
    asOf: date,
    baselineDigest: z.string().regex(/^[0-9a-f]{64}$/),
    mappings: z
      .array(
        z.strictObject({
          sourceSupplierId: id,
          action: z.enum(["merge", "create", "hold"]),
          targetSupplierId: id.nullable(),
          evidence: z.string().trim().min(1).max(1000),
        })
      )
      .max(4000),
  }),
} satisfies RequestSchemas;

export const phase2FreezeInput = {
  query: emptyQuery,
  body: mappingInput.body
    .extend({
      parentReviews: z
        .array(
          z.strictObject({
            poId: id,
            action: z.enum(["retain-proof", "hold"]),
            voucherId: id.nullable(),
            receivableAccountId: id.nullable(),
            evidence: z.string().trim().min(8).max(2000),
          })
        )
        .max(50000),
      creditReviews: z
        .array(
          z.strictObject({
            companyId: id,
            action: z.enum(["retain-pair", "hold"]),
            receivableAccountId: id.nullable(),
            evidence: z.string().trim().min(8).max(2000),
          })
        )
        .max(80),
    })
    .strict(),
} satisfies RequestSchemas;

export const transferPreviewInput = {
  query: emptyQuery,
  body: mappingInput.body.extend({ postingDate: date, reason: z.string().trim().min(10).max(1000) }).strict(),
} satisfies RequestSchemas;

export const otwPreviewInput = {
  query: emptyQuery,
  body: transferPreviewInput.body
    .extend({
      containerIds: z.array(id).min(1).max(200),
      fullGroup: z.boolean().optional(),
      retainedPartnerSuppliers: z
        .array(
          z.strictObject({ sourceSupplierId: id, partnerCompanyId: id, evidence: z.string().trim().min(8).max(2000) })
        )
        .max(100)
        .optional(),
      stockIdentityMode: z.literal("preserve-original-identities").optional(),
      sourcePoNumberMode: z.literal("preserve-original-identities").optional(),
      matchedParentEvidenceReview: z.string().trim().min(8).max(2000).optional(),
      stockMappings: z
        .array(
          z.discriminatedUnion("action", [
            z.strictObject({
              sourceStockItemId: id,
              action: z.literal("existing"),
              targetStockItemId: id,
              evidence: z.string().trim().min(8).max(2000),
            }),
            z.strictObject({
              sourceStockItemId: id,
              action: z.literal("create"),
              code: z.string().trim().min(1).max(50),
              name: z.string().trim().min(1).max(500),
              evidence: z.string().trim().min(8).max(2000),
            }),
          ])
        )
        .max(3000)
        .optional(),
      confirmations: z
        .array(
          z.strictObject({
            containerId: id,
            cost: z
              .string()
              .regex(/^\d+(?:\.\d{1,2})?$/)
              .max(24),
            evidence: z.string().trim().min(8).max(2000),
            parentProof: z
              .strictObject({
                voucherId: id,
                receivableAccountId: id,
                evidence: z.string().trim().min(8).max(2000),
                localCorrectionVoucherIds: z.array(id).min(1).max(2).optional(),
                previousContainerNumber: z
                  .string()
                  .trim()
                  .regex(/^[A-Za-z]{4}\d{7}$/)
                  .optional(),
              })
              .optional(),
          })
        )
        .max(200),
    })
    .strict(),
} satisfies RequestSchemas;

export const parentCutoverPreviewInput = {
  query: emptyQuery,
  body: z.strictObject({
    erpCompanyId: id,
    asOf: date,
    baselineDigest: z.string().regex(/^[0-9a-f]{64}$/),
    childDecisions: z
      .array(
        z.strictObject({
          companyId: id,
          action: z.enum(["reparent", "keep"]),
          evidence: z.string().trim().min(8).max(2000),
        })
      )
      .max(80),
    legacyCredits: z
      .array(
        z.strictObject({
          companyId: id,
          formerParentReceivableAccountId: id,
          evidence: z.string().trim().min(8).max(2000),
        })
      )
      .max(80),
  }),
} satisfies RequestSchemas;

export const quickPreviewBody = z.strictObject({
  erpCompanyId: id,
  asOf: date,
  reviewEvidence: z.string().trim().min(8).max(1000),
  otw: otwPreviewInput.body
    .omit({ erpCompanyId: true, asOf: true })
    .extend({ fullGroup: z.literal(true) })
    .strict(),
  parent: parentCutoverPreviewInput.body.omit({ erpCompanyId: true, asOf: true }),
});
export const historicalPreviewInput = {
  query: emptyQuery,
  body: z.union([otwPreviewInput.body, quickPreviewBody]),
} satisfies RequestSchemas;

export const testCommitInput = {
  query: emptyQuery,
  body: z.union([
    z.strictObject({
      mode: z.literal("credit-handover"),
      erpCompanyId: id,
      asOf: date,
      expectedDigest: z.string().regex(/^[a-f0-9]{64}$/),
      backupReference: z.string().trim().min(8).max(2000),
      confirmation: z.literal(CREDIT_HANDOVER_CONFIRMATION),
    }),
    z.strictObject({
      erpCompanyId: id,
      asOf: date,
      parent: parentCutoverPreviewInput.body.omit({ erpCompanyId: true, asOf: true }),
      otw: otwPreviewInput.body
        .omit({ erpCompanyId: true, asOf: true })
        .extend({ fullGroup: z.literal(true) })
        .strict(),
      expectedOriginalParentDigest: z.string().regex(/^[0-9a-f]{64}$/),
      expectedOriginalOtwDigest: z.string().regex(/^[0-9a-f]{64}$/),
      expectedProvisioningDigest: z.string().regex(/^[0-9a-f]{64}$/),
      provisioningEvidence: z.string().trim().min(8).max(2000),
      expectedContainerCount: z.number().int().min(1).max(200),
      expectedLandedTotal: z
        .string()
        .regex(/^\d+\.\d{2}$/)
        .max(24),
      confirmation: z.literal(TEST_CUTOVER_CONFIRMATION),
      backupReference: z.string().trim().min(8).max(2000),
    }),
  ]),
} satisfies RequestSchemas;

export const productionCommitInput = {
  query: emptyQuery,
  body: testCommitInput.body.options[1]
    .omit({ confirmation: true, backupReference: true, expectedContainerCount: true, expectedLandedTotal: true })
    .strict(),
} satisfies RequestSchemas;

export const productionDigestInput = productionCommitInput;
