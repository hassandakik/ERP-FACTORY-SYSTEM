/** The Advances tab of the Factory workers hub with a few workers, as the API returns them. */
import { screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryAdvancesTab from "@/pages/factory/workers-hub/FactoryAdvancesTab";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export const ADVANCES = "/api/factory/advances";
export const advance = (id: number, workerName: string, changes = {}) => ({
  id,
  companyId: 1,
  workerId: id,
  advanceDate: "2026-06-01",
  amount: "100.00",
  remainingBalance: "60.00",
  cashAccountId: 4,
  notes: null,
  fullyPaid: false,
  repaymentType: "salary_deduction",
  createdAt: "2026-06-01T08:00:00.000Z",
  workerName,
  ...changes,
});
export const alice = advance(1, "Alice Uwase");
export const bruno = advance(2, "Bruno Mugisha", { advanceDate: "2026-05-10", repaymentType: "manual_repayment" });
export const chantal = advance(3, "Chantal Ineza", { remainingBalance: "0.00", fullyPaid: true, notes: "Rent" });

const workers = ["Alice Uwase", "Bruno Mugisha", "Chantal Ineza"].map((fullName, index) => ({
  id: index + 1,
  fullName,
  active: index < 2,
}));

export function openAdvances({ api, ...options }: RenderPageOptions = {}) {
  return renderPage(<FactoryAdvancesTab />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get("/api/factory/settings", {});
      fake.get("/api/factory/workers", workers);
      fake.get("/api/factory/cash-accounts", [
        { id: 4, name: "Main cash", code: "1000" },
        { id: 5, name: "Bank", code: "1010" },
      ]);
      fake.get(ADVANCES, [alice, bruno, chantal]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
}

/** Opens one of the entries of the Actions menu. */
export async function openAction(page: RenderedPage, testId: string) {
  await screen.findByTestId("row-advance-1");
  await page.user.click(screen.getByTestId("button-advances-actions"));
  await page.user.click(await screen.findByTestId(testId));
  return screen.findByRole("dialog");
}
export const dialogClosed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
