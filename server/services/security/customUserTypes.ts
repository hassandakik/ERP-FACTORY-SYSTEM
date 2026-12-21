import { validPageActionSignatures } from "@shared/customPageActions";
import { validCustomRoutePaths } from "@shared/customRoutePages";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { systemSettings, userCompanyRoles } from "@shared/schema";
import { validCustomFactoryPages } from "@shared/customFactoryPages";
import { ACCESS_CONTROL_RESOURCES } from "@shared/accessControlV2";
import { validCustomBusinessGrants, VERIFIED_CUSTOM_ACTION_NAMES } from "@shared/customBusinessActions";
import { CUSTOM_BASE, type TypeDirectory } from "@shared/customUserTypes";
import type { DatabaseOrTransaction } from "../../db";

const typeSchema = z
  .strictObject({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    grants: z.array(z.string().max(100)),
    factoryPages: z.array(z.string().max(100)).refine(validCustomFactoryPages).optional(),
    strictDataReads: z.literal(true).optional(),
    maskFinancialFields: z.literal(true).optional(),
    customRoutePaths: z.array(z.string().max(150)).refine(validCustomRoutePaths).optional(),
    pageActionSignatures: z.array(z.string().max(180)).refine(validPageActionSignatures).optional(),
    businessActions: z
      .array(
        z.strictObject({
          resource: z.enum(ACCESS_CONTROL_RESOURCES),
          action: z.enum(VERIFIED_CUSTOM_ACTION_NAMES),
          days: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable().optional(),
        })
      )
      .refine(validCustomBusinessGrants)
      .optional(),
    members: z.array(z.number().int().positive()),
  })
  .refine((entry) => !entry.maskFinancialFields || entry.strictDataReads === true)
  .refine((entry) => !entry.strictDataReads || entry.businessActions !== undefined)
  .refine((entry) => entry.customRoutePaths === undefined || entry.strictDataReads === true)
  .refine((entry) => entry.pageActionSignatures === undefined || entry.businessActions !== undefined);
const directorySchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  types: z.array(typeSchema),
});

export const typeEditSchema = z.strictObject({
  companyId: z.number().int().positive(),
  revision: z.number().int().nonnegative(),
  entry: typeSchema,
  remove: z.boolean(),
});

export function directoryKey(companyId: number) {
  return `custom-user-types:v1:${companyId}`;
}

export function parseDirectory(value: string | null): TypeDirectory {
  if (value === null) throw new Error("Invalid user type directory");
  return directorySchema.parse(JSON.parse(value));
}

/** Lock in the same order as the admin save: directory, then membership.
 * A delegated deletion holds both locks through its mutation transaction. */
async function lockTypeDirectory(executor: DatabaseOrTransaction, companyId: number) {
  await executor
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.key, directoryKey(companyId)))
    .for("share");
}

export async function assignedType(executor: DatabaseOrTransaction, companyId: number, userId: string, lock = false) {
  if (lock) await lockTypeDirectory(executor, companyId);
  const query = executor
    .select({ id: userCompanyRoles.id, value: systemSettings.value, updatedAt: systemSettings.updatedAt })
    .from(userCompanyRoles)
    .innerJoin(systemSettings, eq(systemSettings.key, directoryKey(companyId)))
    .where(
      and(
        eq(userCompanyRoles.companyId, companyId),
        eq(userCompanyRoles.userId, userId),
        eq(userCompanyRoles.role, CUSTOM_BASE)
      )
    )
    .limit(1);
  const [row] = await (lock ? query.for("share", { of: userCompanyRoles }) : query);
  if (!row) return null;
  const entry = parseDirectory(row.value).types.find((item) => item.members.includes(row.id));
  return entry ? { entry, updatedAt: row.updatedAt } : null;
}
