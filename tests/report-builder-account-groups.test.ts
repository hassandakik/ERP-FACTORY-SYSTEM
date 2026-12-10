import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  accountSelectionSchema,
  reportSourceRequestSchema,
  type ReportAccountIdentity,
} from "../shared/reportBuilder/dataSources";
import { accountSearchSchema } from "../shared/reportBuilder/accountGroups";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { normalizeSourceRequest, sha256 } from "../server/services/reportBuilder/automation-grant/snapshotProvenance";
import type { AccountPickerGrant } from "../server/services/reportBuilder/shared/accountPickerAccess";

const m = vi.hoisted(() => ({
  transaction: vi.fn(),
  get: vi.fn(),
  members: vi.fn(),
  create: vi.fn(),
  replace: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
  list: vi.fn(),
  verify: vi.fn(),
  search: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction: m.transaction } }));
vi.mock("../server/services/reportBuilder/source-engine/sourceEngine", () => ({ assertIndependentReportTransaction: vi.fn() }));
vi.mock("../server/services/reportBuilder/shared/accountPickerCatalog", () => ({
  verifyPickerMembers: m.verify,
  readPickerAccounts: m.search,
}));
vi.mock("../server/services/reportBuilder/account-group/accountGroupRepository", async (importOriginal) => {
  const original = await importOriginal<typeof import("../server/services/reportBuilder/account-group/accountGroupRepository")>();
  return {
    ...original,
    AccountGroupRepository: class {
      get = m.get;
      members = m.members;
      create = m.create;
      replace = m.replace;
      update = m.update;
      audit = m.audit;
      list = m.list;
    },
  };
});
import { membershipDigest, verifyMembershipCommitment } from "../server/services/reportBuilder/account-group/accountGroupRepository";
import {
  createReportAccountGroup,
  updateReportAccountGroup,
  archiveReportAccountGroup,
  buildAccountGroupBinding,
  readReportAccountGroup,
} from "../server/services/reportBuilder/account-group/accountGroupService";
import { searchReportAccounts } from "../server/services/reportBuilder/accountPicker";

const id = "00000000-0000-4000-8000-000000000001";
const group = { id, companyId: 1, name: "Cash", archived: false, updatedAt: new Date("2026-11-24T00:00:00Z") };
const members: ReportAccountIdentity[] = [
  { companyId: 1, accountKind: "bank", accountId: 11 },
  { companyId: 1, accountKind: "ledger", accountId: 11 },
  { companyId: 2, accountKind: "customer", accountId: 11 },
];
const grant: AccountPickerGrant = {
  actorId: "test",
  canBrowseCompany: async () => true,
  canBrowseKind: async () => true,
  canReadAccount: async () => true,
  canManageGroup: async () => true,
};
const scope = <T>(work: () => T) =>
  runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [2], "authorized-companies"), work);
const input = { name: "Cash", members };
const update = { ...input, groupId: id, expectedUpdatedAt: group.updatedAt.toISOString() };

beforeEach(() => {
  for (const mock of Object.values(m)) mock.mockReset();
  m.transaction.mockImplementation((work) => work({}));
  m.get.mockResolvedValue(group);
  m.create.mockResolvedValue(group);
  m.members.mockResolvedValue(members);
  m.update.mockImplementation(async (row, changes) => ({ ...row, ...changes }));
});
describe("account identity and source requests", () => {
  it("rejects exact duplicates but accepts repeated IDs of different kinds or companies", () => {
    expect(accountSelectionSchema.safeParse(members).success).toBe(true);
    expect(accountSelectionSchema.safeParse([...members, members[0]]).success).toBe(false);
  });
  it("requires exact company scope and disallows mixing selection modes", () => {
    const request = { source: "account-balances", companyIds: [1, 2], accountSelections: members, asOf: "2026-11-24" };
    expect(reportSourceRequestSchema.safeParse(request).success).toBe(true);
    expect(reportSourceRequestSchema.safeParse({ ...request, companyIds: [1] }).success).toBe(false);
    expect(reportSourceRequestSchema.safeParse({ ...request, accountKind: "bank", recordIds: [11] }).success).toBe(
      false
    );
    expect(reportSourceRequestSchema.safeParse({ ...request, maxRows: 2 }).success).toBe(false);
  });
  it("fingerprints selections independently of member ordering", () => {
    const base = { source: "account-balances", companyIds: [1, 2], asOf: "2026-11-24" };
    const fingerprint = (selection: ReportAccountIdentity[]) =>
      sha256(
        JSON.stringify(
          normalizeSourceRequest(reportSourceRequestSchema.parse({ ...base, accountSelections: selection }))
        )
      );
    expect(fingerprint(members)).toBe(fingerprint([...members].reverse()));
    expect(fingerprint(members)).not.toBe(fingerprint(members.slice(0, 2).concat({ ...members[2], accountId: 12 })));
  });
  it("rejects partial, substituted or uncommitted group membership", () => {
    const proofs = [{ metadata: { memberCount: members.length, membershipSha256: membershipDigest(members) } }];
    expect(verifyMembershipCommitment([...members].reverse(), proofs)).toHaveLength(3);
    expect(() => verifyMembershipCommitment(members.slice(0, 2), proofs)).toThrow(
      expect.objectContaining({ code: "FORBIDDEN" })
    );
    expect(() =>
      verifyMembershipCommitment(
        members.map((a, i) => (i === 0 ? { ...a, accountId: 99 } : a)),
        proofs
      )
    ).toThrow();
    expect(() => verifyMembershipCommitment(members, [])).toThrow();
  });
});
describe("account picker and group lifecycle", () => {
  it("checks authorization before account search and rejects arbitrary SQL", async () => {
    expect(accountSearchSchema.safeParse({ companyId: 1, accountKind: "ledger", sql: "SELECT *" }).success).toBe(false);
    await expect(scope(() => searchReportAccounts({ companyId: 3, accountKind: "bank" }, grant))).rejects.toMatchObject(
      { code: "FORBIDDEN" }
    );
    expect(m.transaction).not.toHaveBeenCalled();
  });
  it("returns only permitted account records and advances the scanned cursor", async () => {
    m.search.mockResolvedValue(
      [1, 2, 3].map((accountId) => ({ companyId: 1, accountKind: "bank", accountId, name: "Synthetic" }))
    );
    const result = await scope(() =>
      searchReportAccounts(
        { companyId: 1, accountKind: "bank", limit: 2 },
        { ...grant, canReadAccount: async (a) => a.accountId === 1 }
      )
    );
    expect(result.items.map((a) => a.accountId)).toEqual([1]);
    expect(result.next).toBe(2);
  });
  it("creates an audited mixed-account group only after checking all members", async () => {
    const result = await scope(() => createReportAccountGroup(input, grant));
    expect(result.members).toHaveLength(3);
    expect(m.verify).toHaveBeenCalledWith(expect.anything(), expect.any(Array));
    expect(m.replace).toHaveBeenCalledWith(group, expect.any(Array), 0);
    expect(m.audit).toHaveBeenCalledWith(group, "created", expect.any(Array));
  });
  it("rejects unauthorized account selection before writes", async () => {
    await expect(
      scope(() => createReportAccountGroup(input, { ...grant, canReadAccount: async (a) => a.companyId !== 2 }))
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.transaction).not.toHaveBeenCalled();
  });
  it("locks group edits and rejects stale revisions", async () => {
    await expect(
      scope(() => updateReportAccountGroup({ ...update, expectedUpdatedAt: "2026-11-23T00:00:00Z" }, grant))
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(m.replace).not.toHaveBeenCalled();
    await scope(() => updateReportAccountGroup(update, grant));
    expect(m.get).toHaveBeenLastCalledWith(id, true);
    expect(m.replace).toHaveBeenCalledWith(group, expect.any(Array), 3);
  });
  it("does not expose a group after member permissions are revoked", async () => {
    await expect(
      scope(() => readReportAccountGroup({ groupId: id }, { ...grant, canReadAccount: async (a) => a.companyId !== 2 }))
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("archives without deleting membership or altering saved template selections", async () => {
    await scope(() =>
      archiveReportAccountGroup(
        { groupId: id, expectedUpdatedAt: group.updatedAt.toISOString(), archived: true },
        grant
      )
    );
    expect(m.replace).not.toHaveBeenCalled();
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ archived: true }), "archived", members);
  });
  it("copies explicit identities into a relative-period template binding and rejects archived presets", async () => {
    const binding = await scope(() =>
      buildAccountGroupBinding({ groupId: id }, { key: "cash", period: { mode: "month-to-date" } }, grant)
    );
    expect(binding).toMatchObject({
      source: "account-balances",
      companyIds: [1, 2],
      accountSelections: members,
      maxRows: 3,
    });
    expect(binding.accountSelections).not.toBe(members);
    m.get.mockResolvedValue({ ...group, archived: true });
    await expect(
      scope(() => buildAccountGroupBinding({ groupId: id }, { key: "cash", period: { mode: "month-to-date" } }, grant))
    ).rejects.toMatchObject({ code: "ARCHIVED" });
  });
});
