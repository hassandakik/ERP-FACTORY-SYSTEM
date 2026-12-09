import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  targetRole: "Admin",
  activeRole: "Admin",
  hidden: [] as string[],
  canonical: vi.fn(),
  lookup: vi.fn(),
  scope: vi.fn(),
}));
vi.mock("../db", () => ({ db: {} }));
vi.mock("../storage", () => ({
  storage: {
    getUserCompaniesWithRoles: async () => [
      { companyId: 1, role: st.activeRole },
      { companyId: 5, role: st.targetRole },
    ],
    getUser: async () => ({ active: true, hiddenErpCostFields: st.hidden }),
    getCompanyById: async () => ({ active: true }),
    getVoucherById: st.lookup,
  },
}));
vi.mock("../helpers/runWithGroupCompanyScope", () => ({ runWithGroupCompanyScope: st.scope }));
vi.mock("../services/security/activeCompanyPermissionContext", () => ({
  getActiveCompanyPermissionContext: async () => ({ userId: "u1", role: st.activeRole, companyId: 1 }),
}));
vi.mock("../services/security/userFeatureOverrideStore", () => ({
  loadUserPermissionMap: async () => new Map([["mod_accounting", false]]),
}));
vi.mock("./voucher-entries/sendCanonicalVoucherView", () => ({ sendCanonicalVoucherView: st.canonical }));
vi.mock("../services/accounting/balances/ledgerBalanceEngine", () => ({
  getPartyBalances: async (_db: unknown, { companyId, ids }: { companyId: number; ids: number[] }) => ({
    parties: ids.map((id) => ({ id, deleted: false, closing: `${companyId * 100}.00` })),
  }),
}));
vi.mock("../services/immutableStockTransferRevisionLifecycle", () => ({
  listImmutableStockTransferRevisions: vi.fn(),
  resolveTransferIdByVoucher: vi.fn(),
}));
vi.mock("./vouchers/voucherDetailBatching", () => ({ loadVoucherRelatedData: vi.fn() }));
vi.mock("../services/rental/rentalVoucherTenantRead", () => ({
  withPropertiesRentalTenantNames: async (_id: number, rows: unknown[]) => rows,
}));

import { sendGlobalDaybookVoucherPreview } from "./globalDaybookVoucherPreview";

function request() {
  const session = { userId: "u1", currentCompanyId: 1, currentRole: st.activeRole };
  const res = { json: vi.fn(), setHeader: vi.fn() };
  return {
    session,
    res,
    call: (ownerId = 5) => sendGlobalDaybookVoucherPreview({ session } as never, res as never, 81, ownerId, "u1"),
  };
}

describe("authorized global Daybook preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    st.targetRole = "Admin";
    st.activeRole = "Admin";
    st.hidden = [];
    st.scope.mockImplementation((_id, _allowed, read) => read());
    st.lookup.mockResolvedValue({ id: 81, companyId: 5, voucherType: "Journal", voucherNumber: "JV81" });
    st.canonical.mockImplementation((_scope, res) =>
      res.json([{ id: 17, ledgerAccountId: 19, debitAmount: "300", creditAmount: "0" }])
    );
  });
  it("reads the canonical voucher and book balances in the owner scope without changing the session", async () => {
    const { call, res, session } = request();
    await call();
    expect(st.scope).toHaveBeenCalledWith(5, new Set([5]), expect.any(Function));
    expect(st.canonical).toHaveBeenCalledWith({ id: 81, companyId: 5, userId: "u1", role: "Admin" }, expect.anything());
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        voucher: expect.objectContaining({ id: 81, companyId: 5 }),
        cashAccountBalance: "500.00",
        entryBalances: { 17: "500.00" },
      })
    );
    expect(session.currentCompanyId).toBe(1);
  });
  it("rejects an unassigned company before reading the voucher", async () => {
    await expect(request().call(99)).rejects.toMatchObject({ status: 403 });
    expect(st.canonical).not.toHaveBeenCalled();
  });
  it.each(["POS", "View Only", "Normal User"])(
    "does not load full ledger details for a %s owner-company role",
    async (role) => {
      st.targetRole = role;
      await expect(request().call()).rejects.toMatchObject({ status: 403 });
      expect(st.canonical).not.toHaveBeenCalled();
    }
  );
  it("honors an Owner's accounting denial", async () => {
    st.targetRole = "Owner";
    await expect(request().call()).rejects.toMatchObject({ status: 403 });
    expect(st.canonical).not.toHaveBeenCalled();
  });
  it("honors hidden amounts", async () => {
    st.hidden = ["daybook_amounts"];
    await expect(request().call()).rejects.toMatchObject({ status: 403 });
    expect(st.canonical).not.toHaveBeenCalled();
  });
  it("does not expose a voucher after an ownership mismatch", async () => {
    st.lookup.mockResolvedValue({ id: 81, companyId: 9 });
    await expect(request().call()).rejects.toMatchObject({ status: 404 });
    expect(st.canonical).not.toHaveBeenCalled();
  });
});
