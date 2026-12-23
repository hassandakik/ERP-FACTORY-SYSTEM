/** A supplier's settlement statement: ledger, corrections, currency pools and linked suppliers. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, sheetRows } from "../../settings/workbooks";
import { SUPPLIERS, dialog, openSuppliers, pick, type, type SuppliersPage } from "./suppliersPage";
import { brokerStatement, pool, statement } from "./supplierStatement";

const FX = "/api/factory/supplier-fx-transfers";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

async function openStatement(id: number, data: object, options: RenderPageOptions = {}) {
  window.history.replaceState(null, "", `/?supplierId=${id}`);
  const page = openSuppliers({
    ...options,
    api: (api) => {
      api.get(`${SUPPLIERS}/${id}/statement`, data);
      api.get("/api/factory/fx-rates/latest/EUR", { saved: true, rate: "1.1555" });
      api.get("/api/factory/fx-rates/latest/GBP", { saved: false, rate: "1" });
      options.api?.(api);
    },
  });
  await screen.findByTestId("text-statement-supplier-name");
  return page;
}
const row = (key: string) => within(screen.getByTestId(`row-ledger-${key}`));
async function confirmDelete(page: SuppliersPage) {
  await page.user.click(await screen.findByRole("button", { name: /^(Yes, )?Delete$/ }));
}

describe("supplier statement ledger", () => {
  it("keeps one running balance over purchases, payments, commissions and settlements", async () => {
    const page = await openStatement(2, statement());
    expect(screen.getByTestId("text-supplier-ledger-total-purchases")).toHaveTextContent("$500.00");
    // 80 EUR paid as $100, $50 by voucher, $20 by a converted one; optional and unconverted vouchers count nothing.
    expect(screen.getByTestId("text-supplier-ledger-total-payments")).toHaveTextContent("$170.00");
    expect(screen.getByTestId("text-supplier-ledger-balance")).toHaveTextContent("$285.00 CR");
    expect(row("o-81").getByText(/^\$130\.00/)).toBeInTheDocument();
    expect(await screen.findByText(/Payment #51 \(USD 100\.00 · System rate \$1\.1555\/EUR\)/)).toBeInTheDocument();
    expect(screen.getByText(/PV-63 \(USD unresolved · System rate unavailable \(GBP\)\)/)).toBeInTheDocument();
    expect(row("vp-62").getByText("(Optional)")).toBeInTheDocument();
    expect(screen.getByTestId("text-statement-total-containers")).toHaveTextContent("1/ 2 total");
    expect(screen.getByTestId("text-statement-total-kg")).toHaveTextContent("500 kg");
    expect(screen.getByText("Ines")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Supplier Details/ }));
    expect(screen.queryByText("Ines")).toBeNull();
    for (const period of ["yesterday", "this_month", "this_year", "today"])
      await page.user.click(screen.getByTestId(`button-stat-date-filter-${period}`));
    expect(screen.queryByTestId("row-ledger-c-31")).toBeNull();
    await page.user.click(screen.getByTestId("button-stat-date-filter-all"));
    expect(screen.getByTestId("row-ledger-c-31")).toBeInTheDocument();
    await page.user.click(screen.getByRole("switch"));
    await waitFor(() =>
      expect(page.api.callsTo("GET", `${SUPPLIERS}/2/statement`).at(-1)?.url).toContain("includeOtw=true")
    );
  });

  it("exports the ledger with each side marked, and folds each section away", async () => {
    const page = await openStatement(2, statement());
    const saved = captureDownloads();
    await page.user.click(screen.getByTestId("button-export-supplier-statement"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    const cells = JSON.stringify(await sheetRows(saved[0].blob));
    for (const text of ["CONT-31", "On the Way", "400.00 CR", "100.00 DR", "(Optional)"]) expect(cells).toContain(text);
    await page.user.click(screen.getByText("Account Ledger"));
    expect(screen.queryByTestId("row-ledger-c-31")).toBeNull();
    await page.user.click(screen.getByText("FX Settlement Log"));
    expect(screen.queryByTestId("row-fx-transfer-71")).toBeNull();
  });

  it("asks before deleting a payment, a settlement or a commission, and keeps the opening stock", async () => {
    const page = await openStatement(2, statement(), {
      api: (api) => {
        api.delete("/api/factory/supplier-payments/51", respond(409, { message: "Month is closed" }));
        api.delete(`${FX}/71`, {});
        api.patch("/api/factory/raw-stock/opening-balance/81", {});
      },
    });
    await page.user.click(row("p-51").getByRole("button", { name: "Delete" }));
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(row("p-51").getByRole("button", { name: "Delete" }));
    await confirmDelete(page);
    expect(await screen.findByText(/Month is closed/)).toBeInTheDocument();
    await page.user.click(within(screen.getByTestId("row-fx-transfer-71")).getByRole("button", { name: "Delete" }));
    await confirmDelete(page);
    await waitFor(() => expect(page.sent("DELETE", `${FX}/71`)).toHaveLength(1));
    await page.user.click(row("o-81").getByRole("button", { name: "Delete" }));
    await confirmDelete(page);
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/raw-stock/opening-balance/81")).toEqual([{ commissionAmount: "0" }])
    );
    expect(page.api.callsTo("DELETE", /raw-stock/)).toEqual([]);
  });

  it("edits an opening commission without wiping its saved notes", async () => {
    let answer: object = respond(400, { message: "Rate needed" });
    const OB = "/api/factory/raw-stock/opening-balance/81";
    const page = await openStatement(2, statement(), { api: (api) => api.patch(OB, () => answer) });
    await page.user.click(row("o-81").getByRole("button", { name: "Edit" }));
    const edit = await dialog("Edit OB Commission");
    type(edit.getByLabelText("Amount"), "40");
    type(edit.getByLabelText("Currency"), "usd");
    type(edit.getByLabelText("Person / Broker"), "Sami");
    await page.user.click(edit.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Rate needed/)).toBeInTheDocument();
    expect(page.sent("PATCH", OB)[0]).toEqual({
      rawStockId: 81,
      commissionAmount: "40",
      commissionCurrencyCode: "USD",
      commissionPersonName: "Sami",
    });
    answer = {};
    type(edit.getByLabelText("Notes"), "agreed");
    await page.user.click(edit.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("PATCH", OB)[1]).toMatchObject({ commissionNotes: "agreed" });
  });

  it("moves a container to another supplier", async () => {
    let answer: object = respond(400, { message: "Already there" });
    const MOVE = "/api/factory/containers/31/move-supplier";
    const page = await openStatement(2, statement(), { api: (api) => api.post(MOVE, () => answer) });
    await page.user.click(row("c-31").getByRole("button", { name: "Move to another supplier" }));
    const move = await dialog("Move Container");
    await pick(page, move.getByRole("combobox"), "Berlin Recycling");
    await page.user.click(move.getByRole("button", { name: /^Move/ }));
    expect((await screen.findAllByText(/Already there/)).length).toBeGreaterThan(0);
    answer = { toSupplierName: "Berlin Recycling", fromSupplierName: "Lyon Textiles" };
    await page.user.click(move.getByRole("button", { name: /^Move/ }));
    expect(await screen.findByText("Moved to Berlin Recycling")).toBeInTheDocument();
    expect(page.sent("POST", MOVE)[1]).toMatchObject({ targetSupplierId: 4 });
  });

  it("renames, and stays on the statement when deletion is refused", async () => {
    let answer: object = respond(409, { message: "It has containers" });
    const page = await openStatement(2, statement(), {
      api: (api) => {
        api.patch(`${SUPPLIERS}/2`, {});
        api.delete(`${SUPPLIERS}/2/permanent`, () => answer);
      },
    });
    await page.user.click(screen.getByTestId("button-rename-linked-supplier"));
    const rename = await dialog("Rename Supplier");
    expect(rename.getByRole("textbox", { name: "Supplier name" })).toHaveValue("Lyon Textiles");
    type(rename.getByRole("textbox", { name: "Supplier name" }), "Lyon Wool");
    await page.user.click(rename.getByTestId("button-confirm-rename"));
    await waitFor(() => expect(page.sent("PATCH", `${SUPPLIERS}/2`)).toEqual([{ name: "Lyon Wool" }]));
    for (const refused of [true, false]) {
      if (!refused) answer = {};
      await page.user.click(await screen.findByTestId("button-delete-linked-supplier"));
      await page.user.click(await screen.findByTestId("button-confirm-delete-supplier"));
      if (refused) expect(await screen.findByText(/It has containers/)).toBeInTheDocument();
      if (refused) expect(screen.getByTestId("text-statement-supplier-name")).toBeInTheDocument();
    }
    expect(await screen.findByTestId("factory-suppliers-directory")).toBeInTheDocument();
  });

  it("reports a statement that cannot be loaded and an overpaid supplier", async () => {
    window.history.replaceState(null, "", "/?supplierId=5");
    openSuppliers({ api: (api) => api.get(`${SUPPLIERS}/5/statement`, respond(404, { message: "gone" })) });
    expect(await screen.findByText("Could not load statement")).toBeInTheDocument();
  });

  it("warns when more was paid than owed", async () => {
    await openStatement(2, statement({ statement: [], obCommissions: [], fxTransfers: [] }), { role: "View Only" });
    expect(screen.getByText("Overpayment detected")).toBeInTheDocument();
    expect(screen.getByText(/\$170\.00 USD overpaid/)).toBeInTheDocument();
    expect(row("p-51").queryByRole("button")).toBeNull();
  });
});

describe("currency pools", () => {
  const pools = [
    pool("EUR", { netPayable: "300", totalCommission: "20", remainingCommission: "5" }),
    pool("GBP", { containers: [], netPayable: "50", totalFreight: "90", totalCommission: "10" }),
    pool("CHF", { containers: [], netPayable: "0", totalFreight: "40", autoSettledFreight: "40" }),
    pool("USD", { containers: [], netPayable: "0", totalCommission: "12" }),
    pool("TRY", { netPayable: "-8" }),
  ];
  it("offers to settle each open pool with the right source and amounts", async () => {
    const page = await openStatement(2, statement({ currencyGroups: pools }), { api: (api) => api.post(FX, {}) });
    await page.user.click(screen.getByRole("button", { name: "Currency Pools" }));
    expect(screen.getAllByText("In broker pool").length).toBeGreaterThan(0);
    expect(screen.getByText("TRY 8.00 CR")).toBeInTheDocument();
    expect(screen.queryByTestId("button-convert-CHF")).toBeNull();
    for (const [code, title, amount] of [
      ["EUR", "Settle EUR to Broker", "300"],
      ["GBP", "Settle GBP to Broker", "50"],
      ["USD", "Transfer Commission to Broker", "12"],
    ]) {
      await page.user.click(screen.getByTestId(`button-convert-${code}`));
      const settle = await dialog(title);
      expect(settle.getByRole("textbox", { name: `Amount (${code})` })).toHaveValue(amount);
      if (code === "USD") await page.user.click(settle.getByRole("button", { name: "Record Transfer" }));
      else await page.user.click(settle.getByRole("button", { name: "Cancel" }));
    }
    await waitFor(() => expect(page.sent("POST", FX)).toHaveLength(1));
    expect(page.sent("POST", FX)[0]).toMatchObject({
      fromSupplierId: 2,
      toSupplierId: 1,
      fromCurrencyCode: "USD",
      fromAmount: "12",
      fxRateToUsd: "1.000000",
      toAmountUsd: "12.0000",
      sourceType: "commission",
    });
    await page.user.click(screen.getByTestId("button-fx-convert"));
    expect((await dialog("Settle EUR to Broker")).getByRole("textbox", { name: "Amount (EUR)" })).toHaveValue("300");
  });
});

describe("settling a supplier that has no broker", () => {
  const standalone = { ...statement().supplier, id: 4, parentId: null, name: "Berlin Recycling" };
  it.each([
    ["USD", { totalCommission: "12", netPayable: "0" }, "Settle Commission"],
    ["USD", { totalFreight: "30", netPayable: "30" }, "Settle Freight"],
    ["GBP", { totalFreight: "30", netPayable: "30" }, "Settle GBP → USD"],
  ])("offers %s with %j as %s", async (code, extra, title) => {
    const page = await openStatement(
      4,
      statement({
        supplier: standalone,
        currencyGroups: [pool("EUR", { netPayable: "0" }), pool(code, { containers: [], ...extra })],
      })
    );
    await page.user.click(screen.getByRole("button", { name: "Currency Pools" }));
    await page.user.click(screen.getByTestId(`button-convert-${code}`));
    expect((await dialog(title)).getByTestId("button-submit-fx-conversion")).toBeInTheDocument();
  });
  it("transfers freight owed by a linked supplier to its broker", async () => {
    const page = await openStatement(
      2,
      statement({
        currencyGroups: [
          pool("EUR", { netPayable: "0" }),
          pool("USD", { containers: [], totalFreight: "30", netPayable: "30" }),
        ],
      })
    );
    await page.user.click(screen.getByRole("button", { name: "Currency Pools" }));
    await page.user.click(screen.getByTestId("button-convert-USD"));
    expect(await dialog("Transfer Freight to Broker")).toBeTruthy();
  });
});

describe("a broker's own statement", () => {
  it("lists linked suppliers' exposure, settles to the pool and opens a supplier", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = await openStatement(1, brokerStatement(), {
      api: (api) => api.get(`${SUPPLIERS}/2/statement`, statement()),
    });
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
    expect(screen.getByText("EUR 300.00")).toBeInTheDocument();
    expect(screen.getByText("$20.00 CR")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-export-linked-statement"));
    expect(opened).toHaveBeenCalledWith(`${SUPPLIERS}/1/linked-statement/export?includeOtw=false`, "_blank");
    await page.user.click(screen.getAllByRole("button", { name: "Settle to Pool" })[0]);
    const settle = await dialog("Settle EUR to Broker");
    expect(settle.getByRole("textbox", { name: "Amount (EUR)" })).toHaveValue("300");
    await page.user.click(settle.getByRole("button", { name: "Cancel" }));
    await page.user.click(screen.getByText("Linked Supplier Exposure"));
    expect(screen.queryByRole("button", { name: "Lyon Textiles" })).toBeNull();
    await page.user.click(screen.getByText("Linked Supplier Exposure"));
    await page.user.click(screen.getByRole("button", { name: "Lyon Textiles" }));
    await waitFor(() => expect(screen.getByTestId("text-statement-supplier-name")).toHaveTextContent("Lyon Textiles"));
    await page.user.click(screen.getByTestId("button-back-suppliers"));
    expect(await screen.findByTestId("factory-suppliers-directory")).toBeInTheDocument();
  });
});
