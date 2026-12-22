import * as gcLshiMovement from "../server/services/stats/gcLshiMovement";
import { beforeEach, describe, expect, it, vi, onTestFinished } from "vitest";
import { classifyEquityAccounts, classifyNetPositionAccounts, type AccountLike } from "../server/netPositionHelper";
import { isExcludedFromCompany12ManagementReports } from "../server/lib/payrollOverpaymentReporting";
import { readRetailNetPositionStock } from "../server/services/retail/retailNetPositionStock";
import { ledgerCarriesStock } from "../server/services/accounting/perpetualInventory/reportBasis";
import { classifyErpNetPosition, erpNetPositionReads } from "../server/services/accounting/erpNetPositionClassifier";
import {
  erpNetPositionPartyOptions,
  type NetPositionProfile as StandardNetPositionReport,
} from "../server/services/accounting/netPositionRules";

vi.mock("../server/services/retail/retailNetPositionStock", () => ({ readRetailNetPositionStock: vi.fn() }));
vi.mock("../server/services/accounting/perpetualInventory/reportBasis", () => ({ ledgerCarriesStock: vi.fn() }));

beforeEach(() => {
  vi.spyOn(erpNetPositionReads, "readRoleNames").mockResolvedValue(new Map());
});

const reports = ["live", "historical", "excel"] as const;
const types = ["erp", "properties", "retail"] as const;
const account = (id: number, fields: Partial<AccountLike>): AccountLike => ({
  id,
  companyId: 12,
  name: "Account " + id,
  code: "A-" + id,
  accountType: "Asset",
  openingBalance: "0",
  openingBalanceSide: "Dr",
  ...fields,
});

const companyAccounts = [
  account(1, { accountType: "Cash", openingBalance: "100.23" }),
  account(2, { accountType: "Liability", openingBalance: "73.14", openingBalanceSide: "Cr" }),
  account(3, { name: "Prepaid Rent", openingBalance: "10.01", openingBalanceSide: "Cr" }),
  account(4, {
    name: "Insurance Liability",
    accountType: "Liability",
    openingBalance: "11",
    openingBalanceSide: "Cr",
  }),
  account(5, { accountType: "Equity", openingBalance: "20", openingBalanceSide: "Cr" }),
  account(6, { code: "INVENTORY", name: "Inventory", openingBalance: "25.65" }),
  account(7, { subType: "sp_stock", openingBalance: "34" }),
  account(8, { subType: "sp_cost_clearing", openingBalance: "35" }),
  account(9, { accountType: "Customer", openingBalance: "100" }),
  account(4175, { name: "Payroll Overpayments Receivable - October 2026", openingBalance: "435.81" }),
  account(11, { code: "RETAIL-INVENTORY", name: "Retail inventory", openingBalance: "12.34" }),
  account(12, { accountType: "Bank", openingBalance: "1.04", openingBalanceSide: "Cr" }),
  account(13, { accountType: "Income", openingBalance: "22", openingBalanceSide: "Cr" }),
];
const customerLedgerIds = new Set([9]);
const accountBalances = new Map([
  [1, { debit: 2.34, credit: 3.45 }],
  [2, { debit: 1.23, credit: 5.43 }],
  [3, { debit: 1.19, credit: 0 }],
  [6, { debit: 0.01, credit: 0 }],
]);

// Independent copies of the original regular-company filter branches.
function originalAccountSelection(report: StandardNetPositionReport, companyId: number): AccountLike[] {
  if (report === "excel") {
    return companyAccounts
      .filter(
        (a) =>
          a.subType !== "sp_stock" &&
          a.subType !== "sp_cost_clearing" &&
          !(a.accountType === "Liability" && a.name?.startsWith("Insurance"))
      )
      .filter((a) => !customerLedgerIds.has(a.id));
  }
  return companyAccounts
    .filter((a) => a.subType !== "sp_stock" && a.subType !== "sp_cost_clearing")
    .filter((a) => !customerLedgerIds.has(a.id) && !isExcludedFromCompany12ManagementReports(companyId, a));
}

describe("one ERP net-position classifier: standard-company parity", () => {
  it.each(reports)("keeps exact party-loader options for %s", (report) => {
    const date = report === "historical" ? "2026-11-20" : null;
    const original = {
      asOf: date,
      customers: true,
      suppliers: true,
      factorySuppliers: false,
      employees: "erp",
      codes: "erp",
      ...(report === "historical" ? {} : { payrollCurrentBalanceMemo: true }),
      banks: true,
      missingAccounts: false,
    };
    expect(erpNetPositionPartyOptions(report, date, false)).toStrictEqual(original);
  });

  for (const companyType of types) {
    for (const report of reports) {
      for (const ledgerStock of [false, true]) {
        it(`${companyType} ${report} ledger-stock=${ledgerStock}: exact original classification`, async () => {
          vi.clearAllMocks();
          const companyId = 12;
          const toDate = report === "historical" ? "2026-11-20" : null;
          const retailStock = companyType === "retail" ? { accountIds: new Set([6, 11]), value: 37.99 } : null;
          vi.mocked(ledgerCarriesStock).mockResolvedValue(ledgerStock);
          vi.mocked(readRetailNetPositionStock).mockResolvedValue(retailStock);
          const selected = originalAccountSelection(report, companyId);
          const expected = classifyNetPositionAccounts(
            retailStock ? selected.filter((a) => !retailStock.accountIds.has(a.id)) : selected,
            accountBalances,
            { includeSupplierTypeAccounts: true, ledgerStockAccounts: ledgerStock }
          );
          const result = await classifyErpNetPosition({
            companyId,
            companyType,
            toDate,
            companyAccounts,
            accountBalances,
            customerLedgerIds,
            report,
          });
          expect(ledgerCarriesStock).toHaveBeenCalledTimes(1);
          expect(ledgerCarriesStock).toHaveBeenCalledWith(companyId, toDate);
          expect(readRetailNetPositionStock).toHaveBeenCalledTimes(1);
          expect(readRetailNetPositionStock).toHaveBeenCalledWith(
            companyId,
            companyType,
            toDate,
            selected,
            accountBalances
          );
          expect(result).toStrictEqual({
            classified: expected,
            equity: classifyEquityAccounts(companyAccounts, accountBalances),
            ledgerStock,
            retailStock,
          });
        });
      }
    }
  }

  // The former "legacy" supplier-partner path: SP account list, no ledger stock.
  it.each(reports)("supplier_partner %s: SP account list and no ledger-stock lookup", async (report) => {
    vi.clearAllMocks();
    vi.mocked(readRetailNetPositionStock).mockResolvedValue(null);
    const spAccounts = [
      ...companyAccounts,
      account(20, { accountType: "Liability", subType: "sp_payable", openingBalance: "5", openingBalanceSide: "Cr" }),
      account(21, { accountType: "Asset", subType: "sp_hadi_intercompany", openingBalance: "7" }),
    ];
    const selected = spAccounts.filter(
      (a) =>
        (["Cash", "Loan", "Loans"].includes(a.accountType ?? "") ||
          a.subType === "sp_payable" ||
          (report === "historical" && a.subType === "sp_hadi_intercompany")) &&
        !customerLedgerIds.has(a.id) &&
        (report === "excel" || !isExcludedFromCompany12ManagementReports(12, a))
    );
    const result = await classifyErpNetPosition({
      companyId: 12,
      companyType: "supplier_partner",
      toDate: null,
      companyAccounts: spAccounts,
      accountBalances,
      customerLedgerIds,
      report,
    });
    expect(ledgerCarriesStock).not.toHaveBeenCalled();
    expect(result).toStrictEqual({
      classified: classifyNetPositionAccounts(selected, accountBalances, {
        includeSupplierTypeAccounts: true,
        ledgerStockAccounts: false,
      }),
      equity: classifyEquityAccounts(spAccounts, accountBalances),
      ledgerStock: false,
      retailStock: null,
    });
  });
});

it.each(reports)("uses the full GC account balance once in %s snapshots", async (report) => {
  vi.spyOn(erpNetPositionReads, "readGcLshiLedgerAccounts").mockResolvedValue([{ id: 42 }]);
  vi.mocked(ledgerCarriesStock).mockResolvedValue(false);
  vi.mocked(readRetailNetPositionStock).mockResolvedValue(null);
  const ledgerAccounts = vi.spyOn(gcLshiMovement, "readGcLshiLedgerAccounts").mockResolvedValue([{ id: 42 }]);
  onTestFinished(() => {
    ledgerAccounts.mockRestore();
  });
  const gc = account(42, {
    companyId: 1,
    accountType: "Intercompany",
    subType: "hadi_sp_intercompany",
    openingBalance: "100",
    openingBalanceSide: "Cr",
  });
  const snapshot = async (debit: number) =>
    (
      await classifyErpNetPosition({
        companyId: 1,
        companyType: "erp",
        toDate: "2026-12-08",
        companyAccounts: [gc],
        accountBalances: new Map([[42, { debit, credit: 0 }]]),
        customerLedgerIds: new Set<number>(),
        report,
      })
    ).classified;
  expect(await snapshot(30)).toMatchObject({ onUsTotal: 70, onUsAccounts: [{ id: 42, value: 70 }], forUsTotal: 0 });
  expect(await snapshot(100)).toMatchObject({ onUsAccounts: [], forUsAccounts: [] });
  expect(await snapshot(120)).toMatchObject({ forUsTotal: 20, forUsAccounts: [{ id: 42, value: 20 }], onUsTotal: 0 });
});

it("keeps legacy classification after audited display renames", async () => {
  vi.spyOn(erpNetPositionReads, "readRoleNames").mockResolvedValue(
    new Map([
      [3, "Prepaid Rent"],
      [4, "Insurance Liability"],
    ])
  );
  vi.mocked(ledgerCarriesStock).mockResolvedValue(false);
  vi.mocked(readRetailNetPositionStock).mockResolvedValue(null);
  const renamed = companyAccounts.map((a) => (a.id === 3 || a.id === 4 ? { ...a, name: "Renamed " + a.id } : a));
  const input = {
    companyId: 12,
    companyType: "erp",
    toDate: null,
    companyAccounts: renamed,
    accountBalances,
    customerLedgerIds,
    report: "excel" as const,
  };
  const result = await classifyErpNetPosition(input);
  const expected = classifyNetPositionAccounts(originalAccountSelection("excel", 12), accountBalances, {
    includeSupplierTypeAccounts: true,
    ledgerStockAccounts: false,
  });
  expect(result.classified.forUsTotal).toBe(expected.forUsTotal);
  expect(result.classified.onUsTotal).toBe(expected.onUsTotal);
  // Preserve the prepaid asset's original classification and amount while displaying its current name.
  const original = expected.forUsAccounts.find((a) => a.id === 3);
  expect(original).toBeDefined();
  expect(result.classified.forUsAccounts.find((a) => a.id === 3)).toMatchObject({
    ...original,
    name: "Renamed 3",
    classificationName: "Prepaid Rent",
  });
  expect(result.classified.onUsAccounts.some((a) => a.id === 4)).toBe(false);
});
