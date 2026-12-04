/**
 * Weekly flat bonus reviews for the week of Monday 16 November 2026: two
 * approved and unpaid, one paid, one rejected and one paid then reversed.
 */
import type { WeeklyRow } from "@/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsTable";

export const WEEKLY_PAYMENTS = "/api/factory/production-target-bonuses/weekly-payments";
export const RECONCILE = "/api/factory/production-target-bonuses/weekly-reconciliation";
export const ACCOUNTS = "/api/factory/staff-tracking/production-bonuses/payment-accounts";

export function weeklyRow(
  reviewId: number,
  workerId: number,
  workerName: string,
  extra: Partial<WeeklyRow> = {}
): WeeklyRow {
  return {
    reviewId,
    weekStart: "2026-11-16",
    weekEnd: "2026-11-21",
    workerId,
    workerName,
    targetBales: "60",
    creditedBales: 72,
    extraBales: "12",
    approvedAmount: "25.00",
    methodVersionId: 3,
    decisionStatus: "approved",
    reviewedBy: "Supervisor",
    reviewedAt: "2026-11-22T08:00:00Z",
    snapshot: { categories: [{ categoryLabel: "Pressing", creditedBales: 72 }] },
    paymentId: null,
    paymentStatus: null,
    paymentDate: null,
    cashAccountName: null,
    voucherId: null,
    reversalVoucherId: null,
    cashAccountId: null,
    ...extra,
  };
}

export const weeklyRows: WeeklyRow[] = [
  weeklyRow(11, 1, "Ali"),
  weeklyRow(12, 2, "Bea", { approvedAmount: "17.50", creditedBales: 66, extraBales: "6" }),
  weeklyRow(13, 3, "Cid", {
    approvedAmount: "30.00",
    paymentId: 501,
    paymentStatus: "POSTED",
    paymentDate: "2026-11-17",
    cashAccountName: "Cash USD",
    voucherId: 9001,
    cashAccountId: 9,
  }),
  weeklyRow(14, 4, "Dan", { decisionStatus: "rejected", approvedAmount: "0.00", creditedBales: 40, extraBales: "0" }),
  weeklyRow(15, 5, "Eve", {
    approvedAmount: "20.00",
    paymentId: 502,
    paymentStatus: "REVERSED",
    paymentDate: "2026-11-17",
    cashAccountName: "Cash USD",
    voucherId: 9002,
    reversalVoucherId: 9003,
  }),
];

export const accounts = {
  accounts: [
    { id: 9, name: "Cash USD", code: "1010", accountType: "cash", openingCurrency: "USD" },
    { id: 10, name: "Bank ZMW", code: "1020", accountType: "bank", openingCurrency: "ZMW" },
    { id: 11, name: "Bank Main", code: "1030", accountType: "bank", openingCurrency: null },
  ],
};
