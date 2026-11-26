import { z } from "zod";
import { REPORT_ACCOUNT_KINDS, accountSelectionSchema, type ReportAccountIdentity } from "./dataSources";
const positiveId = z.number().int().min(1).max(2147483647);
const uuid = z.string().uuid();
const revision = z.string().datetime({ offset: true });
const name = z.string().trim().min(1).max(200);

export const accountSearchSchema = z
  .object({
    companyId: positiveId,
    accountKind: z.enum(REPORT_ACCOUNT_KINDS),
    query: z.string().trim().max(100).default(""),
    after: z.number().int().min(0).max(2147483647).default(0),
    limit: z.number().int().min(1).max(100).default(50),
    includeInactive: z.boolean().default(false),
  })
  .strict();

export const createAccountGroupSchema = z.object({ name, members: accountSelectionSchema }).strict();
export const updateAccountGroupSchema = z
  .object({
    groupId: uuid,
    expectedUpdatedAt: revision,
    name,
    members: accountSelectionSchema,
  })
  .strict();
export const archiveAccountGroupSchema = z
  .object({
    groupId: uuid,
    expectedUpdatedAt: revision,
    archived: z.boolean(),
  })
  .strict();
export const accountGroupReadSchema = z.object({ groupId: uuid }).strict();
export const accountGroupListSchema = z
  .object({
    archived: z.boolean().default(false),
    after: uuid.optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();

export interface AccountPickerRow extends ReportAccountIdentity {
  name: string;
  code: string | null;
  accountType: string | null;
  active: boolean;
  linkedLedgerId: number | null;
}

export interface AccountPickerCompany {
  companyId: number;
  name: string;
  appMode: string | null;
}
