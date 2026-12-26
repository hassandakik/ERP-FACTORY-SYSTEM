import { eq, ne } from "drizzle-orm";
import { companies, userCompanyRoles, users } from "@shared/schema";
import { db } from "../../../db";
import { hashPassword, verifyPassword } from "../../../routes/helpers/passwordHelpers";
import type { StagingConfig } from "./stagingConfig";

export const SAMPLE_COMPANY = Object.freeze({ name: "Sample Trading (test data)", code: "HMD-CONNECTOR-TEST" });

// Fixed ids keep the two accounts stable when the service restarts on the same database.
export const STAGING_ADMIN = Object.freeze({
  id: "00000000-0000-4000-8000-00000000a001",
  username: "test-admin",
  role: "Admin",
  posViewOnly: false,
});
export const STAGING_STAFF = Object.freeze({
  id: "00000000-0000-4000-8000-00000000a002",
  username: "test-staff",
  role: "Manager",
  posViewOnly: true,
});

/** The sample company is put in when the image is built. Any other company means this is not its database. */
async function sampleCompanyId() {
  const [foreign] = await db
    .select({ id: companies.id })
    .from(companies)
    .where(ne(companies.code, SAMPLE_COMPANY.code))
    .limit(1);
  if (foreign) throw new Error("staging_foreign_company");
  const [sample] = await db
    .select({ id: companies.id })
    .from(companies)
    .where(eq(companies.code, SAMPLE_COMPANY.code))
    .limit(1);
  if (!sample) throw new Error("staging_sample_company");
  return sample.id;
}

async function prepareAccount(companyId: number, account: typeof STAGING_ADMIN | typeof STAGING_STAFF, secret: string) {
  const { id, username, role, posViewOnly } = account;
  const [user] = await db.select({ password: users.password }).from(users).where(eq(users.id, id)).limit(1);
  // Changing a user row ends that person's AI connections, so only a really new password is written.
  if (user && (await verifyPassword(secret, user.password)).valid) return;
  const password = await hashPassword(secret);
  if (user) {
    await db.update(users).set({ password }).where(eq(users.id, id));
    return;
  }
  await db.transaction(async (tx) => {
    await tx.insert(users).values({ id, username, password, active: true });
    await tx.insert(userCompanyRoles).values({ userId: id, companyId, role, posViewOnly });
  });
}

/** Creates or updates the two test accounts and returns the sample company's number. */
export async function prepareStagingAccounts(config: StagingConfig) {
  const companyId = await sampleCompanyId();
  await prepareAccount(companyId, STAGING_ADMIN, config.adminPassword);
  await prepareAccount(companyId, STAGING_STAFF, config.staffPassword);
  return companyId;
}
