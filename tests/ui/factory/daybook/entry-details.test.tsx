/** Factory daybook: the details each kind of entry opens. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { dialogClosed, entry, openDaybook, openGroup, viewEntry } from "./daybookWorld";

const table = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole("row")
    .map((row) =>
      within(row)
        .queryAllByRole("cell")
        .map((cell) => cell.textContent)
    );

describe("container entries", () => {
  const container = {
    id: 9,
    containerNumber: "MSKU-9",
    supplierId: 3,
    supplierName: "Kigali Textiles",
    origin: "Poland",
    currencyCode: "EUR",
    fxRateToUsd: "1.1",
    fxRateConfirmed: true,
    totalKg: "20000",
    ratePerKg: "0.5",
    freight: "900",
    freightCurrencyCode: "USD",
    commissionAmount: "100",
    commissionCurrencyCode: "EUR",
    actualReceivedKg: "19000",
    finalPayableAmount: "11000",
    finalPayableAmountUsd: "12100",
  };

  it("breaks a container import down, with the supplier's balance, and opens the container", async () => {
    const item = entry(1, "CONTAINER_IMPORT", { referenceId: 9, referenceTable: "factory_containers" });
    const page = openDaybook([item], {
      api: (api) => {
        api.get("/api/factory/containers/9", container);
        api.get("/api/factory/suppliers/3/balance", { balance: "2500.00" });
      },
    });
    const dialog = await viewEntry(page, item);
    expect(await within(dialog).findByText("$2,500")).toBeVisible();
    expect(dialog).toHaveTextContent("Kigali Textiles");
    expect(dialog).toHaveTextContent("Origin: Poland");
    expect(dialog).toHaveTextContent("(19,000 kg received)");
    expect(table(dialog)).toEqual(
      expect.arrayContaining([
        ["Goods (Raw Stock)", "20,000 kg", "€0.5/kg", "€10,000"],
        ["Freight", "—", "—", "$900"],
        ["Commission", "—", "—", "€100"],
        ["Actual Received", "19,000 kg"],
      ])
    );
    await page.user.click(within(dialog).getByTestId("button-open-container"));
    expect(page.path()).toBe("/factory/containers?edit=9");
    await dialogClosed();
  });

  it("shows the goods as pending until any kilos are received", async () => {
    const item = entry(1, "CONTAINER_IMPORT", { referenceId: 9 });
    const page = openDaybook([item], {
      api: (api) =>
        api.get("/api/factory/containers/9", {
          ...container,
          supplierId: null,
          supplierName: null,
          origin: null,
          currencyCode: null,
          freight: "0",
          commissionAmount: null,
          actualReceivedKg: null,
        }),
    });
    const dialog = await viewEntry(page, item);
    expect(await within(dialog).findByText("Pending")).toBeVisible();
    expect(dialog).toHaveTextContent("Unknown Supplier");
    expect(within(dialog).queryByText("Freight")).not.toBeInTheDocument();
  });

  it.each([
    ["OFFLOAD_RAW_STOCK", "Offload Raw Stock", { metaJson: JSON.stringify({ containerId: 9 }) }],
    ["COMMISSION", "Commission", { metaJson: JSON.stringify({ containerId: 9 }) }],
    ["OTHER_CHARGE", "Other Charge", { referenceId: 9, referenceTable: "factory_containers" }],
  ])("names the container of a %s entry and opens it, from the details or the row", async (txType, title, changes) => {
    const item = entry(2, txType, changes);
    const page = openDaybook([item], { api: (api) => api.get("/api/factory/containers/9", container) });
    const dialog = await viewEntry(page, item);
    expect(within(dialog).getByRole("heading", { name: title })).toBeVisible();
    await waitFor(() => expect(dialog).toHaveTextContent("MSKU-9"));
    expect(dialog).toHaveTextContent("Kigali Textiles");
    expect(within(dialog).getByTestId("factory-daybook-view-amount")).toHaveTextContent("$120");
    await page.user.click(within(dialog).getByTestId("button-open-container"));
    await dialogClosed();
    expect(page.path()).toBe("/factory/containers?edit=9");
    await page.user.click(screen.getByTestId("button-pencil-2"));
    expect(page.path()).toBe("/factory/containers?edit=9");
  });
});

describe("production entries", () => {
  it("shows a mix batch with the share of each source", async () => {
    const item = entry(3, "MIX_BATCH_TOPUP", { referenceId: 7, referenceTable: "factory_mix_batches" });
    const source = { mixBatchId: 7, costPerKg: "0.50", sourceType: "container", supplierName: null };
    const page = openDaybook([item], {
      api: (api) => {
        api.get("/api/factory/mix-batches/7", {
          id: 7,
          batchCode: "MB-7",
          name: "Morning mix",
          operatorUser: "Bruno",
          status: "OPEN",
          totalWeightKg: "1000",
          totalCost: "500",
          costPerKg: "0.5",
        });
        api.get("/api/factory/mix-batches/7/sources", [
          { ...source, id: 1, weightKg: "500", totalCost: "250", sourceType: "batch", sourceBatchCode: "MB-6" },
          { ...source, id: 2, weightKg: "250", totalCost: "125", supplierName: "Kigali", containerNumber: "MSKU-9" },
          { ...source, id: 3, weightKg: "150", totalCost: "75", containerNumber: "MSKU-8" },
          { ...source, id: 4, weightKg: "100", totalCost: "50" },
        ]);
      },
    });
    const dialog = await viewEntry(page, item);
    expect(await within(dialog).findByText("Mixed From (4 sources · 1,000 kg total)")).toBeVisible();
    expect(dialog).toHaveTextContent("Operator: Bruno");
    const rows = table(dialog).map((cells) => cells.slice(0, 2));
    expect(rows).toEqual(
      expect.arrayContaining([
        ["MB-6Carry-forward batch50.0% of batch", "500 kg"],
        ["KigaliContainer: MSKU-925.0% of batch", "250 kg"],
        ["MSKU-815.0% of batch", "150 kg"],
        ["Source #410.0% of batch", "100 kg"],
        ["Total", "1,000 kg"],
      ])
    );
    await page.user.click(within(dialog).getByTestId("button-open-mix-batch"));
    expect(page.path()).toBe("/factory/mix-batches");
  });

  it("puts all bales entered in a day together", async () => {
    const bale = (ref: string, productName: string) => ({
      id: 1,
      ref,
      productName,
      weightKg: "45.5",
      status: "IN_STOCK",
    });
    const bales = (...list: ReturnType<typeof bale>[]) => ({ metaJson: JSON.stringify({ bales: list }) });
    const page = openDaybook([
      entry(4, "BALE_STOCK_ENTRY", bales(bale("R1", "Dress"), bale("R2", "Shirt"))),
      entry(5, "BALE_STOCK_ENTRY", bales(bale("R3", "Dress"))),
    ]);
    await openGroup(page, "BALE_STOCK_ENTRY");
    expect(await screen.findByText("3 bales")).toBeVisible();
    await page.user.click(screen.getByTestId("button-view-bale-summary"));
    const dialog = await screen.findByTestId("dialog-view-entry");
    expect(dialog).toHaveTextContent("136.5 kg");
    expect(table(dialog)).toEqual(
      expect.arrayContaining([
        ["Dress", "2", ""],
        ["Shirt", "1", ""],
      ])
    );
  });

  it("opens a removed bale in the barcode lookup, and says when bales were not recorded", async () => {
    const recorded = entry(6, "BALE_REMOVAL", {
      metaJson: JSON.stringify({
        bales: [{ id: 1, ref: "R/1", productName: "Dress", weightKg: "45.5", status: "REMOVED" }],
      }),
    });
    const page = openDaybook([recorded, entry(7, "BALE_REMOVAL", { metaJson: "not json" })]);
    let dialog = await viewEntry(page, recorded);
    expect(dialog).toHaveTextContent("Removed Bales (1)");
    await page.user.click(within(dialog).getByTestId("view-bale-row-R/1"));
    expect(page.path()).toBe("/factory/barcode-lookup?ref=R%2F1");
    await dialogClosed();
    await page.user.click(screen.getByTestId("button-view-7"));
    dialog = await screen.findByTestId("dialog-view-entry");
    expect(dialog).toHaveTextContent("Bale details were not recorded for this entry");
  });

  it("shows what a waste disposal wrote off", async () => {
    const item = entry(8, "WASTE_DISPOSAL", { currencyCode: "EUR", amountCurrency: "100.00", amountUsd: "110.00" });
    const page = openDaybook([item]);
    const dialog = await viewEntry(page, item);
    expect(dialog).toHaveTextContent("Written Off Value");
    expect(within(dialog).getByTestId("factory-daybook-view-amount")).toHaveTextContent("$110");
    expect(within(dialog).getByTestId("factory-daybook-original-amount")).toHaveTextContent("Original: €100");
  });
});

describe("loading entries", () => {
  const item = entry(9, "LOADING_CREATED", { referenceId: 12, referenceTable: "customer_orders" });
  const order = {
    id: 12,
    customerId: 5,
    customerName: "Lusaka Traders",
    customerCode: "C-5",
    destination: "Lusaka",
    containerNotes: "Gate 2",
    status: "LOADING",
    proformaName: "PF-1",
    loadingStartedAt: "2026-06-14T06:00:00.000Z",
    subtotalBales: "2600.00",
    freightAmount: "400.00",
    grandTotal: "3000.00",
    lines: [
      { id: 1, articleCode: "A1", productName: "Dress", quantity: 10, pricePerBale: "100.00", totalPrice: "1000.00" },
      // Priced per kilo: only the line total says what it is worth.
      { id: 2, articleCode: null, productName: null, quantity: 5, pricePerBale: null, totalPrice: "1600.00" },
    ],
    bales: [{ id: 1, weight: "45.5", articleCode: "A1", baleName: "Dress" }],
  };

  it("shows the order being loaded with its lines and totals", async () => {
    const page = openDaybook([item], { api: (api) => api.get("/api/factory/customer-orders/12", order) });
    const dialog = await viewEntry(page, item);
    await within(dialog).findByText("Lusaka Traders");
    for (const text of ["Destination: Lusaka", "Gate 2", "Proforma: PF-1", "Expected Bales15", "Scanned Bales1"])
      expect(dialog).toHaveTextContent(text);
    expect(table(dialog)).toEqual(
      expect.arrayContaining([
        ["A1Dress", "10", "$100", "$1,000"],
        ["—", "5", "—", "$1,600"],
        ["Total", "15", "", "$2,600"],
        ["Freight", "$400"],
        ["Grand Total", "$3,000"],
      ])
    );
    await page.user.click(within(dialog).getByTestId("button-open-loading-order"));
    expect(page.path()).toBe("/factory/customer-orders");
  });

  it("groups the scanned bales when the order has no lines", async () => {
    const bales = [
      { id: 1, weight: "40", articleCode: "S1", baleName: "Shirt" },
      { id: 2, weight: "45.5", articleCode: "A1", baleName: "Dress" },
      { id: 3, weight: "44.5", articleCode: "A1", baleName: "Dress" },
      { id: 4, weight: "10", articleCode: null, baleName: null },
    ];
    const bare = { id: 12, customerId: 5, customerName: null, status: "LOADING", lines: [], bales, grandTotal: "0" };
    const page = openDaybook([item], { api: (api) => api.get("/api/factory/customer-orders/12", bare) });
    const dialog = await viewEntry(page, item);
    await within(dialog).findByText("Customer #5");
    expect(table(dialog).slice(1)).toEqual([
      ["Dress", "2", "90"],
      ["Shirt", "1", "40"],
      ["Unknown", "1", "10"],
      ["Total", "4", "140"],
    ]);
  });
});

describe("payroll entries", () => {
  it("shows how the net pay of a worker was made up", async () => {
    const item = entry(10, "PAYROLL_PAYMENT", { referenceId: 30, referenceTable: "factory_payrolls" });
    const page = openDaybook([item], {
      api: (api) =>
        api.get("/api/factory/payroll/30/summary", {
          id: 30,
          workerId: 2,
          workerName: "Alice Uwase",
          workerCode: "HMD2",
          workerPosition: "Press",
          periodStart: "2026-06-01",
          periodEnd: "2026-06-15",
          status: "PAID",
          cashAccountName: null,
          baseSalary: "200.00",
          baleEarnings: "50.00",
          balesCount: 25,
          kgEarnings: "10.00",
          kgProcessed: "100",
          overtimePay: "15.00",
          overtimeHours: "3",
          bonuses: "5.00",
          transport: "20.00",
          deductions: "10.00",
          advances: "40.00",
          netSalary: "250.00",
          presentDays: 12,
          absentDays: 1,
          totalWorkingDays: 13,
          notes: "Half month",
        }),
    });
    const dialog = await viewEntry(page, item);
    await within(dialog).findByText("Period: 2026-06-01 – 2026-06-15");
    expect(table(dialog)).toEqual(
      expect.arrayContaining([
        ["Paid From", "Cash"],
        ["Bale Earnings(25 bales)", "$50"],
        ["KG Earnings(100 kg)", "$10"],
        ["Overtime(3 hrs)", "$15"],
        ["Gross Earnings", "$300"],
        ["Deductions", "−$10"],
        ["Advance Recovery", "−$40"],
        ["Net Pay", "$250"],
      ])
    );
    for (const text of ["Days Present12", "Days Absent1", "Working Days13", "Half month"])
      expect(dialog).toHaveTextContent(text);
  });
});

describe("voucher entries", () => {
  const cash = { id: 1, accountName: "Main cash", ledgerAccountId: 4, debitAmount: "0", creditAmount: "120" };
  const rent = { id: 2, accountName: "Rent", ledgerAccountId: 8, debitAmount: "120", creditAmount: "0" };
  const voucher = (txType: string) =>
    entry(11, txType, { referenceId: 40, referenceTable: "vouchers", optional: txType === "JOURNAL" });

  it.each([
    [
      "PAYMENT",
      "Paid From",
      [
        ["Rent", "$120"],
        ["TOTAL", "$120"],
      ],
    ],
    [
      "JOURNAL",
      null,
      [
        ["Main cash", "$120"],
        ["Rent", "$120"],
        ["TOTAL", "$120"],
      ],
    ],
  ])("shows the accounts of a %s with their balance now", async (txType, source, expected) => {
    const item = voucher(txType);
    const page = openDaybook([item], {
      api: (api) => {
        api.get("/api/vouchers/40/view-entries", { entries: [cash, rent] });
        api.get("/api/accounts/ledger/4/balance", { balance: "900.00" });
        api.get("/api/accounts/ledger/8/balance", { balance: null });
      },
    });
    const dialog = await viewEntry(page, item);
    await waitFor(() => expect(dialog).toHaveTextContent("Current balance: Unavailable"));
    if (source) {
      expect(dialog).toHaveTextContent(source);
      expect(within(dialog).getByTestId("factory-voucher-source-balance")).toHaveTextContent("900");
    }
    const rows = table(dialog)
      .slice(1)
      .map(([name, amount]) => [name?.replace(/Current balance.*/, ""), amount]);
    expect(rows).toEqual(expected.map(([name, amount]) => [name === "TOTAL" ? rows.at(-1)?.[0] : name, amount]));
  });

  it("shows both sides of any other voucher, and says when it has no lines", async () => {
    const item = voucher("FREIGHT");
    const page = openDaybook([item], {
      api: (api) => api.get("/api/vouchers/40/view-entries", { entries: [cash, rent] }),
    });
    const dialog = await viewEntry(page, item);
    await within(dialog).findByText("Rent");
    expect(table(dialog)).toEqual(
      expect.arrayContaining([
        ["Main cash", "-", "$120"],
        ["Rent", "$120", "-"],
      ])
    );
    page.unmount();
    const empty = openDaybook([item], { api: (api) => api.get("/api/vouchers/40/view-entries", { entries: [] }) });
    expect(within(await viewEntry(empty, item)).getByText("No entries found")).toBeVisible();
  });
});
