import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import FactoryDaybook from "@/pages/factory/daybook/FactoryDaybook";
import { factoryDaybookExportActions } from "@/pages/factory/daybook/factoryDaybookExportActions";
import * as operationalExcelExport from "@/lib/operationalExcelExport";
import { createUsdReportProjection } from "@/lib/usdReportProjection";
import { respond, type FakeHandler } from "./fakeApi";
import { renderPage } from "./pageHarness";

// A spy on the real export module (no vi.mock) records each workbook request.
const exportOperationalWorkbook = vi
  .spyOn(operationalExcelExport, "exportOperationalWorkbook")
  .mockResolvedValue(undefined as never);

const date = "2026-11-11";
const entry = {
  id: 71,
  companyId: 1,
  txDate: date,
  txType: "PAYMENT",
  description: "Cash transfer",
  currencyCode: "USD",
  amountCurrency: "913.87",
  amountUsd: "913.87",
  fxRateToUsd: "1",
  optional: false,
  createdBy: null,
  referenceId: 91,
  referenceTable: "vouchers",
  voucherNumber: "PV-91",
  metaJson: null,
  createdAt: date,
};
const envelope = { items: [entry], total: 1, page: 1, limit: 250, totalPages: 1 };

function showPage(permission: FakeHandler) {
  return renderPage(<FactoryDaybook />, {
    route: "/factory/daybook",
    appMode: "factory",
    factoryAccess: { companyId: 1, hasFactoryAccess: true, hiddenCostFields: [] },
    api: (api) => {
      api.get("/api/my-erp-pages", permission);
      api.get("/api/factory/daybook", envelope);
      api.get("/api/vouchers/91/view-entries", [
        { id: 1, accountName: "Cash sales", debitAmount: "913.87", creditAmount: "0" },
      ]);
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/factory/daybook");
  sessionStorage.clear();
});

it.each(["restricted", "pending", "failed", "malformed"])(
  "keeps financial exports and drilldowns closed when monetary access is %s",
  async (state) => {
    const replies: Record<string, FakeHandler> = {
      restricted: { hiddenErpCostFields: ["daybook_amounts"] },
      pending: () => new Promise(() => {}),
      failed: respond(503, { message: "Unavailable" }),
      malformed: { pageKeys: [] },
    };
    const page = showPage(replies[state]);
    const group = await screen.findByTestId(`button-toggle-condensed-${date}-PAYMENT`);
    await page.user.click(group);
    await page.user.click(await screen.findByTestId("button-view-71"));
    const dialog = within(await screen.findByTestId("dialog-view-entry"));
    expect(dialog.getByText(/PV-91/)).toBeVisible();
    expect(dialog.queryByText(/913.87/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-daybook-export")).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/vouchers/91/view-entries")).toHaveLength(0);
    expect(exportOperationalWorkbook).not.toHaveBeenCalled();
  }
);

it("downloads both complete monetary workbooks for a user with confirmed amount access", async () => {
  const page = showPage({ hiddenErpCostFields: [] });
  await screen.findByTestId(`button-toggle-condensed-${date}-PAYMENT`);
  for (const [index, type] of ["summary", "detail"].entries()) {
    await page.user.click(await screen.findByTestId("button-daybook-export"));
    await page.user.click(await screen.findByTestId(`export-option-daybook-${type}`));
    await waitFor(() => expect(exportOperationalWorkbook).toHaveBeenCalledTimes(index + 1));
    expect(exportOperationalWorkbook.mock.calls[index][0].sheets[0].rows[0]).toMatchObject({
      Amount: 913.87,
    });
  }
});

it("rejects stale or directly invoked export actions before a read and after a permission change", async () => {
  const reply = Promise.withResolvers<typeof envelope>();
  const page = showPage({ hiddenErpCostFields: [] });
  await screen.findByTestId(`button-toggle-condensed-${date}-PAYMENT`);
  let allowed = false;
  const actions = factoryDaybookExportActions({
    canExportAmounts: () => allowed,
    queryParams: new URLSearchParams(),
    formatDisplayDate: String,
    setIsExportingDetailed: vi.fn(),
    toast: vi.fn(),
    exportProjection: createUsdReportProjection({
      selectedCurrency: "USD",
      baseCurrency: "USD",
      displayCurrency: "USD",
      exchangeRate: 1,
    }),
  });
  const before = page.api.callsTo("GET", "/api/factory/daybook").length;
  await actions.handleExportToExcel();
  await actions.handleExportDetailedToExcel();
  expect(page.api.callsTo("GET", "/api/factory/daybook")).toHaveLength(before);
  page.api.get("/api/factory/daybook", () => reply.promise);
  allowed = true;
  const pending = actions.handleExportDetailedToExcel();
  await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/daybook")).toHaveLength(before + 1));
  allowed = false;
  reply.resolve(envelope);
  await pending;
  expect(exportOperationalWorkbook).not.toHaveBeenCalled();
  expect(page.api.callsTo("GET", "/api/vouchers/91/view-entries")).toHaveLength(0);
});
