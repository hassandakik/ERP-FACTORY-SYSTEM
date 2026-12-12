// Extracted from ./productWriteRoutes.ts (authorization, duplicate-name check and insert for new products).
import type { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { factoryBaleProducts, users, userCompanyRoles } from "@shared/schema";
import { db } from "../../../db";
import { verifySupervisorPassword } from "../helpers/_helpers";
import { cleanProductCode } from "./productArticleCodes";
import type { createFactoryProductInput } from "./factoryProductRouteSchemas";
import { isPrivilegedRole } from "../../../lib/privilegedRoles";

type CreateFactoryProductBody = z.infer<typeof createFactoryProductInput.body>;

/** Optional text-valued columns copied from the request when present and not blank. */
const OPTIONAL_TEXT_FIELDS = [
  "description",
  "weightPerBaleKg",
  "sellingPrice",
  "productionPrice",
  "labelDesignColor",
  "source",
] as const;

/**
 * Non-privileged callers must name an active Admin/Owner/Developer of this
 * company with a valid password. Returns the 403 message, or null when allowed.
 */
export async function productCreationAuthorizationError(
  callerRole: string,
  adminAuth: CreateFactoryProductBody["adminAuth"],
  companyId: number
) {
  const isPrivileged = isPrivilegedRole(callerRole);
  if (isPrivileged) return null;
  if (!adminAuth?.username || !adminAuth?.password) {
    return "Admin authorization required to create products";
  }
  const [adminUser] = await db.select().from(users).where(eq(users.username, adminAuth.username));
  if (!adminUser || !adminUser.active) {
    return "Invalid admin credentials";
  }
  const passwordValid = await verifySupervisorPassword(adminAuth.password, adminUser.password);
  if (!passwordValid) {
    return "Invalid admin credentials";
  }
  const [adminRole] = await db
    .select()
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, adminUser.id), eq(userCompanyRoles.companyId, companyId)));
  if (!adminRole || !isPrivilegedRole(adminRole.role)) {
    return "The provided user does not have admin access to this company";
  }
  return null;
}

/** Whether another product of the company already has this name (case-insensitive). */
export async function productNameTaken(companyId: number, nameToCheck: string) {
  const [nameDup] = await db
    .select({ id: factoryBaleProducts.id })
    .from(factoryBaleProducts)
    .where(
      and(eq(factoryBaleProducts.companyId, companyId), sql`LOWER(${factoryBaleProducts.name}) = LOWER(${nameToCheck})`)
    );
  return Boolean(nameDup);
}

// Build explicit insert values (bypasses drizzle-zod coercion issues)
function buildProductInsertValues(
  companyId: number,
  body: CreateFactoryProductBody,
  ac: string,
  c: string
): typeof factoryBaleProducts.$inferInsert {
  const v: typeof factoryBaleProducts.$inferInsert = {
    companyId,
    code: c,
    articleCode: ac || null,
    name: (body.name || "").trim(),
    active: body.active !== undefined ? Boolean(body.active) : true,
  };
  if (body.categoryId != null) v.categoryId = parseInt(String(body.categoryId));
  for (const field of OPTIONAL_TEXT_FIELDS) {
    if (body[field] != null && body[field] !== "") v[field] = String(body[field]);
  }
  return v;
}

/** DrizzleQueryError wraps the real pg error in .cause; either message may name the unique violation. */
function isCodeUniqueViolation(insertErr: unknown) {
  const insertErrObj = insertErr as { cause?: { message?: string }; message?: string };
  const causeMsg: string = insertErrObj.cause?.message || "";
  const msg: string = insertErrObj.message || "";
  const combined = causeMsg + msg;
  return combined.includes("unique") || combined.includes("duplicate");
}

/**
 * Try insert; if code/articleCode constraint fires (race condition),
 * keep incrementing the numeric suffix until we find a free slot.
 */
export async function insertProductWithCodeRetry(
  companyId: number,
  body: CreateFactoryProductBody,
  articleCode: string,
  code: string
) {
  const knownPrefixesRetry = ["HMD10", "HMD11", "HMD12", "HMD13", "HMD14", "HMD16", "HMD00"];
  const retryPrefix = knownPrefixesRetry.find(
    (p) => articleCode.startsWith(p) && /^\d+$/.test(articleCode.slice(p.length))
  );
  let retryAttempts = 0;
  while (true) {
    try {
      const [product] = await db
        .insert(factoryBaleProducts)
        .values(buildProductInsertValues(companyId, body, articleCode, code))
        .returning();
      return product;
    } catch (insertErr: unknown) {
      if (!isCodeUniqueViolation(insertErr) || !retryPrefix || retryAttempts >= 100) throw insertErr;
      retryAttempts++;
      const currentNum = parseInt(articleCode.slice(retryPrefix.length)) || 0;
      const nextCandidate = `${retryPrefix}${String(currentNum + 1).padStart(3, "0")}`;
      articleCode = nextCandidate;
      code = cleanProductCode(articleCode);
    }
  }
}
