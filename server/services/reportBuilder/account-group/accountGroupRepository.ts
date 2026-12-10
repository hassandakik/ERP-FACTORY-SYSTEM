import { and, eq, gt, sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { reportAccountGroups, reportAccountGroupMembers, reportAuditEvents } from "@shared/schema";
import {
  accountSelectionSchema,
  sortAccountIdentities,
  type ReportAccountIdentity,
} from "@shared/reportBuilder/dataSources";
import { sha256 } from "../automation-grant/snapshotProvenance";
import { TemplateError } from "../templateAccess";
import type { AccountPickerContext } from "../shared/accountPickerAccess";

export type AccountGroupRow = typeof reportAccountGroups.$inferSelect;
export function membershipDigest(members: readonly ReportAccountIdentity[]): string {
  return sha256(JSON.stringify(sortAccountIdentities(members)));
}

export function verifyMembershipCommitment(
  rows: unknown,
  proofs: readonly { metadata: Record<string, unknown> }[]
): ReportAccountIdentity[] {
  const parsed = accountSelectionSchema.safeParse(rows);
  if (
    !parsed.success ||
    proofs.length !== 1 ||
    proofs[0].metadata.memberCount !== parsed.data.length ||
    proofs[0].metadata.membershipSha256 !== membershipDigest(parsed.data)
  ) {
    throw new TemplateError("FORBIDDEN", "Complete authorized group membership unavailable");
  }
  return sortAccountIdentities(parsed.data);
}

export class AccountGroupRepository {
  constructor(
    private readonly tx: DatabaseOrTransaction,
    private readonly context: AccountPickerContext
  ) {}
  private get owner() {
    return this.context.ownerCompanyId;
  }

  async get(id: string, lock = false): Promise<AccountGroupRow> {
    const query = this.tx
      .select()
      .from(reportAccountGroups)
      .where(and(eq(reportAccountGroups.companyId, this.owner), eq(reportAccountGroups.id, id)))
      .limit(1);
    const [row] = await (lock ? query.for("update") : query);
    if (!row) throw new TemplateError("NOT_FOUND", "Account group unavailable");
    return row;
  }

  async list(archived: boolean, limit: number, after?: string): Promise<AccountGroupRow[]> {
    return this.tx
      .select()
      .from(reportAccountGroups)
      .where(
        and(
          eq(reportAccountGroups.companyId, this.owner),
          eq(reportAccountGroups.archived, archived),
          after ? gt(reportAccountGroups.id, after) : undefined
        )
      )
      .orderBy(reportAccountGroups.id)
      .limit(limit);
  }

  async members(group: AccountGroupRow): Promise<ReportAccountIdentity[]> {
    const rows = await this.tx
      .select({
        companyId: reportAccountGroupMembers.sourceCompanyId,
        accountKind: reportAccountGroupMembers.accountKind,
        accountId: reportAccountGroupMembers.accountId,
      })
      .from(reportAccountGroupMembers)
      .where(and(eq(reportAccountGroupMembers.companyId, this.owner), eq(reportAccountGroupMembers.groupId, group.id)))
      .limit(501);
    // RLS on members can hide an unauthorized source company. The owner-only
    // audit commitment is required for every revision, including archive toggles.
    // Never interpret a partially visible list as the whole group.
    const proofs = await this.tx
      .select({ metadata: reportAuditEvents.metadata })
      .from(reportAuditEvents)
      .where(
        and(
          eq(reportAuditEvents.companyId, this.owner),
          eq(reportAuditEvents.entityType, "report-account-group"),
          eq(reportAuditEvents.entityId, group.id),
          sql`${reportAuditEvents.metadata}->>'revision' = ${group.updatedAt.toISOString()}`
        )
      )
      .limit(2);
    return verifyMembershipCommitment(rows, proofs);
  }

  async create(name: string): Promise<AccountGroupRow> {
    const now = new Date();
    const [row] = await this.tx
      .insert(reportAccountGroups)
      .values({
        companyId: this.owner,
        name,
        createdBy: this.context.actorId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return row;
  }

  async replace(
    group: AccountGroupRow,
    members: readonly ReportAccountIdentity[],
    previousCount: number
  ): Promise<void> {
    const removed = await this.tx
      .delete(reportAccountGroupMembers)
      .where(and(eq(reportAccountGroupMembers.companyId, this.owner), eq(reportAccountGroupMembers.groupId, group.id)))
      .returning({ id: reportAccountGroupMembers.id });
    if (removed.length !== previousCount) throw new TemplateError("CONFLICT", "Group membership changed");
    await this.tx.insert(reportAccountGroupMembers).values(
      members.map((member) => ({
        companyId: this.owner,
        groupId: group.id,
        sourceCompanyId: member.companyId,
        accountKind: member.accountKind,
        accountId: member.accountId,
      }))
    );
  }

  async update(group: AccountGroupRow, changes: { name?: string; archived?: boolean }): Promise<AccountGroupRow> {
    const updatedAt = new Date(Math.max(Date.now(), group.updatedAt.getTime() + 1));
    const [row] = await this.tx
      .update(reportAccountGroups)
      .set({ ...changes, updatedAt })
      .where(and(eq(reportAccountGroups.companyId, this.owner), eq(reportAccountGroups.id, group.id)))
      .returning();
    if (!row) throw new TemplateError("CONFLICT", "Account group changed");
    return row;
  }

  async audit(group: AccountGroupRow, action: string, members: readonly ReportAccountIdentity[]): Promise<void> {
    await this.tx.insert(reportAuditEvents).values({
      companyId: this.owner,
      entityType: "report-account-group",
      entityId: group.id,
      action,
      actorId: this.context.actorId,
      metadata: {
        revision: group.updatedAt.toISOString(),
        memberCount: members.length,
        membershipSha256: membershipDigest(members),
      },
    });
  }
}
