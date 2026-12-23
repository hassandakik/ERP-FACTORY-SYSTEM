import type { CostCenter } from "@/api/costCentersApi";

export const BASE = "/api/cost-centers";
const center = (id: number, code: string, name: string, active = true): CostCenter => ({
  id,
  companyId: 1,
  code,
  name,
  description: null,
  parentId: null,
  active,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});
export const centers = [center(1, "ADM", "Office"), center(2, "TRN", "Transport"), center(3, "OLD", "Closed", false)];
export const expenseAccounts = {
  accounts: [
    { id: 40, code: "5010", name: "Fuel", accountType: "Expense" },
    { id: 41, code: "5020", name: "Repairs", accountType: "Expense" },
  ],
};
