import { db } from "../../db";
import { users, userCompanyRoles } from "@shared/schema";
import { inArray, and, eq } from "drizzle-orm";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ChatHistoryRow } from "../../chat/persistence";

interface LoadCompanyChatHistoryInput {
  userIds: string[];
  companyId: number;
  userRole: string | undefined;
  history: ChatHistoryRow[];
}

export async function loadCompanyChatHistory({ userIds, companyId, userRole, history }: LoadCompanyChatHistoryInput) {
  const usersList =
    userIds.length > 0
      ? await db.select({ id: users.id, username: users.username }).from(users).where(inArray(users.id, userIds))
      : [];

  const userMap = new Map(usersList.map((u) => [u.id, u.username]));

  // Fetch roles for all message authors in this company
  let developerUserIds = new Set<string>();
  if (userIds.length > 0) {
    const roleRows = await db
      .select({ userId: userCompanyRoles.userId, role: userCompanyRoles.role })
      .from(userCompanyRoles)
      .where(
        and(
          eq(userCompanyRoles.companyId, companyId),
          eq(userCompanyRoles.role, "Developer"),
          inArray(userCompanyRoles.userId, userIds.map(String))
        )
      );
    developerUserIds = new Set(roleRows.map((r) => String(r.userId)));
  }

  // Admin/Owner cannot see Developer users' chats; Developer can see everything
  const isDeveloper = hasRolePermission(userRole, "system.developer");
  const filteredHistory = isDeveloper ? history : history.filter((h) => !developerUserIds.has(String(h.userId)));

  const enrichedHistory = filteredHistory.map((h) => ({
    ...h,
    username: userMap.get(h.userId ?? "") || "Unknown",
  }));
  return enrichedHistory;
}
