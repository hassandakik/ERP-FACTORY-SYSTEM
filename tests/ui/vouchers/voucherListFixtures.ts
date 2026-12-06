/** Fake API rows for the voucher list and history pages (ledger, stock item, location, optional drafts). */

export const LEDGER_ACCOUNT = { id: 31, code: "1000", name: "Shop Cash" };

export function ledgerEntry(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    voucherId: 500 + id,
    date: "2026-11-0" + Math.min(id, 9),
    particulars: `Entry ${id}`,
    voucherType: "Receipt",
    voucherNumber: `RV-${id}`,
    voucherDescription: null,
    createdAt: "2026-11-01T10:00:00.000Z",
    companyId: 1,
    debit: 0,
    credit: 0,
    ...overrides,
  };
}

/** November 2026 for Shop Cash: opens at 1,000 Cr, takes 500 in, pays 200 out, closes at 1,300 Cr. */
export function ledgerMonth(overrides: Record<string, unknown> = {}) {
  const report = {
    companyId: 1,
    account: LEDGER_ACCOUNT,
    month: 11,
    monthName: "November",
    year: 2026,
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    openingBalance: 1000,
    vouchers: [
      ledgerEntry(1, { credit: 500, particulars: "Cash sale", voucherType: "Receipt" }),
      ledgerEntry(2, { debit: 200, particulars: "Rent paid", voucherType: "Payment" }),
    ],
    totals: { debit: 200, credit: 500 },
    closingBalance: 1300,
    ...overrides,
  };
  let runningBalance = Number(report.openingBalance);
  report.vouchers = report.vouchers.map((voucher) => {
    runningBalance += Number(voucher.credit) - Number(voucher.debit);
    return { ...voucher, runningBalance };
  });
  return report;
}

export function optionalDraft(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    companyId: 1,
    voucherNumber: `DR-${id}`,
    voucherType: "Payment",
    voucherDate: "2026-11-10",
    description: `Draft ${id}`,
    totalAmount: "100.00",
    optional: true,
    createdAt: "2026-11-10T09:00:00.000Z",
    entries: [],
    ...overrides,
  };
}

function stockTxn(overrides: Record<string, unknown>) {
  return {
    date: "2026-11-05",
    particulars: "",
    vchType: "",
    voucherId: 0,
    inwardQty: 0,
    inwardRate: 0,
    inwardValue: 0,
    outwardQty: 0,
    outwardRate: 0,
    outwardValue: 0,
    closingQty: 0,
    closingRate: 0,
    closingValue: 0,
    ...overrides,
  };
}

/** Rice 25kg in November: 10 opening, 20 bought at 5, 5 sold at the POS for 9 each. */
export function stockItemMonth(overrides: Record<string, unknown> = {}) {
  return {
    stockItem: { id: 9, code: "RICE25", name: "Rice 25kg", uom: "BAG" },
    year: 2026,
    month: 11,
    monthName: "November",
    transactions: [
      stockTxn({
        particulars: "Opening Balance",
        isOpeningBalance: true,
        closingQty: 10,
        closingRate: 4,
        closingValue: 40,
      }),
      stockTxn({
        date: "2026-11-03",
        particulars: "PO-77 Delta Mills",
        vchType: "Purchase Import",
        poId: 77,
        inwardQty: 20,
        inwardRate: 5,
        inwardValue: 100,
        closingQty: 30,
        closingRate: 4.67,
        closingValue: 140,
      }),
      stockTxn({
        date: "2026-11-08",
        particulars: "POS sale SALE-12",
        vchType: "POS Sale",
        voucherId: 812,
        isPOS: true,
        outwardQty: 5,
        outwardRate: 4.67,
        outwardValue: 23.35,
        posSellingRate: 9,
        posSellingValue: 45,
        closingQty: 25,
        closingRate: 4.67,
        closingValue: 116.65,
      }),
    ],
    totals: {
      inwardQty: 20,
      inwardRate: 5,
      inwardValue: 100,
      outwardQty: 5,
      outwardRate: 4.67,
      outwardValue: 23.35,
      closingQty: 25,
      closingRate: 4.67,
      closingValue: 116.65,
    },
    ...overrides,
  };
}

/** Rice at the Market Shop in November: 10 opening, 5 in by transfer, 8 produced, 3 sold at the POS. */
export function locationMonth(overrides: Record<string, unknown> = {}) {
  const base = stockItemMonth();
  const txn = (fields: Record<string, unknown>) => ({ ...base.transactions[0], isOpeningBalance: false, ...fields });
  return {
    stockItem: base.stockItem,
    location: { id: 7, code: "SH", name: "Market Shop" },
    year: 2026,
    month: 11,
    monthName: "November",
    transactions: [
      { ...base.transactions[0] },
      txn({
        date: "2026-11-02",
        particulars: "ST-4 from Depot",
        vchType: "Stock Transfer",
        voucherId: 61,
        inwardQty: 5,
        inwardRate: 4,
        inwardValue: 20,
        closingQty: 15,
        closingRate: 4,
        closingValue: 60,
      }),
      txn({
        date: "2026-11-04",
        particulars: "PRD-2 Bagging",
        vchType: "Production",
        voucherId: 62,
        inwardQty: 8,
        inwardRate: 5,
        inwardValue: 40,
        closingQty: 23,
        closingRate: 4.35,
        closingValue: 100,
      }),
      txn({
        date: "2026-11-09",
        particulars: "POS SALE-30",
        vchType: "POS",
        voucherId: 63,
        isPOS: true,
        outwardQty: 3,
        outwardRate: 4.35,
        outwardValue: 13.05,
        posSellingRate: 9,
        posSellingValue: 27,
        closingQty: 20,
        closingRate: 4.35,
        closingValue: 86.95,
      }),
    ],
    totals: base.totals,
    ...overrides,
  };
}
