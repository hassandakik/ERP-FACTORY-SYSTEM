/**
 * Factory worker advance repayments: the list is read as the complete structured
 * page chain; column rules run only over a complete chain, never on Amount, and
 * the KPI cards keep every repayment.
 */
import { screen, within } from "@testing-library/react";
import { RepaymentsView } from "@/pages/factory/factoryadvancestab/components/RepaymentsView";
import type { RepaymentRecord } from "@/pages/factory/factoryadvancestab/types";
import { renderPage } from "../../pageHarness";

const URL = "/api/factory/advance-repayments";

const repayment = (id: number, workerName: string, repaymentDate: string, amount: string): RepaymentRecord => ({
  id,
  advanceId: id,
  workerId: id,
  repaymentDate,
  amount,
  cashAccountId: 1,
  notes: null,
  createdAt: repaymentDate,
  advanceDate: "2026-10-01",
  advanceAmount: "500",
  advanceRemainingBalance: "100",
  workerName,
  cashAccountName: "Main cash",
});

const page = (items: RepaymentRecord[], pageNumber: number, total: number, hasMore: boolean) => ({
  items,
  page: pageNumber,
  limit: 250,
  total,
  hasMore,
});

function open(hasMoreForever = false) {
  return renderPage(<RepaymentsView />, {
    api: (api) => {
      api.get("/api/factory/workers", []);
      api.get(URL, ({ query }) => {
        if (hasMoreForever)
          return page([repayment(Number(query.get("page")), "Loop", "2026-11-01", "1")], 1, 999, true);
        return query.get("page") === "1"
          ? page([repayment(1, "Ali", "2026-11-02", "40.00")], 1, 2, true)
          : page([repayment(2, "Sami", "2026-11-05", "60.00")], 2, 2, false);
      });
    },
  });
}

describe("Factory advance repayment column filters", () => {
  it("reads every page, filters the rows and keeps the KPI cards", async () => {
    const view = open();
    expect(await screen.findByTestId("row-repayment-2")).toBeInTheDocument();
    expect(view.api.callsTo("GET", URL)).toHaveLength(2);
    expect(screen.queryByTestId("advance-repayments-desktop-amount")).toBeNull();
    await view.user.click(screen.getByTestId("advance-repayments-desktop-worker"));
    const picker = await screen.findByRole("dialog", { name: "Worker column filter" });
    await view.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await view.user.click(await within(picker).findByRole("checkbox", { name: "Sami" }));
    await view.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.queryByTestId("row-repayment-1")).toBeNull();
    expect(screen.getByTestId("row-repayment-2")).toBeInTheDocument();
    expect(screen.getByTestId("advance-repayments-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByTestId("text-repayments-count")).toHaveTextContent("2");
  });

  it("offers no column filters when the page chain never completes", async () => {
    open(true);
    expect(await screen.findByTestId("advance-repayments-incomplete")).toBeInTheDocument();
    expect(screen.queryByTestId("advance-repayments-desktop-worker")).toBeNull();
  });
});
