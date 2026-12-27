import { db } from "../../../db";
import { users, userCompanyRoles, factoryUserProfiles, factoryUserPageAccess } from "@shared/schema";
import { hashPassword } from "../../../routes/helpers/_helpers";

interface InsertFactoryUserInput {
  username: string;
  password: string;
  companyId: number;
  displayName: string | null | undefined;
  hasErpAccess: boolean | null | undefined;
  hasFactoryAccess: boolean | null | undefined;
  normalizedPageAccess: string[];
}

export function insertFactoryUser({
  username,
  password,
  companyId,
  displayName,
  hasErpAccess,
  hasFactoryAccess,
  normalizedPageAccess,
}: InsertFactoryUserInput) {
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        username,
        password: await hashPassword(password),
        active: true,
      })
      .returning();

    // Factory users are governed by their page list; "Normal User" is the
    // deny-by-default ERP role. The retired "User" role is not recognised.
    await tx.insert(userCompanyRoles).values({
      userId: created.id,
      companyId,
      role: "Normal User",
    });

    await tx.insert(factoryUserProfiles).values({
      companyId,
      userId: created.id,
      displayName: displayName || username,
      hasErpAccess: hasErpAccess ?? true,
      hasFactoryAccess: hasFactoryAccess ?? true,
    });

    if (normalizedPageAccess.length > 0) {
      await tx.insert(factoryUserPageAccess).values(
        normalizedPageAccess.map((pageKey) => ({
          companyId,
          userId: created.id,
          pageKey,
        }))
      );
    }
    return created;
  });
}
