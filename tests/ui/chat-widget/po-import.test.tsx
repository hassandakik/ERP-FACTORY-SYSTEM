/** Purchase-order files: upload, review, currency confirmation, import and the verification download. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { POImportDraft, POImportResult } from "@/components/chat-widget/chatWidgetTypes";
import { respond } from "../pageHarness";
import { openChat, type ChatOptions } from "./chatPage";

const PARSE = "/api/chatbot/parse-po-file";
const IMPORT = "/api/chatbot/confirm-po-import";
const RATE = "/api/exchange-rates/latest";

const line = {
  rawName: "JEANS A",
  rawCode: "JA",
  stockItemId: 1,
  stockItemName: "Jeans",
  itemName: "Jeans",
  qty: "10",
  rate: "2.50",
  lineTotal: "25.00",
};
const unmatched = {
  ...line,
  rawName: "SHRT",
  rawCode: "S1",
  stockItemId: null,
  stockItemName: "",
  itemName: "SHRT",
  qty: "4",
  rate: "5",
  lineTotal: "20",
};
const charges = { freight: 0, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 0, otherCharges: 0 };
const draft: POImportDraft = {
  poNumber: "PO-9",
  containerNumber: "MSKU9",
  importDate: "2026-12-01",
  currency: "USD",
  supplierId: 4,
  supplierName: "Acme",
  supplierRaw: "ACME LTD",
  lines: [line],
  charges,
  itemsTotal: "25.00",
  grandTotal: "25.00",
  unresolvedSupplier: false,
  unresolvedItems: [],
  allSuppliers: [
    { id: 4, name: "Acme", code: "AC" },
    { id: 5, name: "Bestex", code: "" },
  ],
  allStockItems: [
    { id: 1, name: "Jeans", code: "JN" },
    { id: 2, name: "Shirts", code: "SH" },
  ],
};
const result: POImportResult = {
  success: true,
  poId: 31,
  poNumber: "PO-9",
  containerNumber: "MSKU9",
  containerId: 88,
  supplierId: 4,
  lineCount: 1,
  itemsTotal: "25.00",
  grandTotal: "25.00",
  crossCompany: false,
  availableProformas: [],
};

async function uploadDraft(fields: Partial<POImportDraft> = {}, options: ChatOptions = {}) {
  const chat = await openChat({
    ...options,
    api: (api) => {
      api.post(PARSE, { ...draft, ...fields });
      api.post(IMPORT, result);
      options.api?.(api);
    },
  });
  await chat.page.user.upload(screen.getByTestId("input-po-file"), new File(["x"], "po.csv", { type: "text/csv" }));
  const card = within(await screen.findByTestId("po-import-draft-card"));
  return { ...chat, card, imported: () => chat.page.sent("POST", IMPORT) };
}

describe("Reviewing a purchase-order file", () => {
  it("uploads the chosen file and imports exactly the reviewed order", async () => {
    const { page, card, imported } = await uploadDraft();
    const form = page.sent("POST", PARSE)[0];
    expect(form instanceof FormData && form.get("file")).toMatchObject({ name: "po.csv" });
    await page.user.clear(card.getByLabelText("PO Number"));
    await page.user.type(card.getByLabelText("PO Number"), "PO-10");
    await page.user.clear(card.getByLabelText("Container"));
    expect(screen.getByTestId("button-confirm-po-import")).toBeDisabled();
    await page.user.type(card.getByLabelText("Container"), "MSKU10");
    fireEvent.change(card.getByLabelText("Import Date"), { target: { value: "2026-12-02" } });
    await page.user.click(card.getByRole("button", { name: /Charges & Deductions/ }));
    await page.user.clear(card.getByLabelText("Freight"));
    await page.user.type(card.getByLabelText("Freight"), "100");
    await page.user.clear(card.getByLabelText("Discount"));
    await page.user.type(card.getByLabelText("Discount"), "5");
    expect(card.getByText("USD 120.00")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-po-import"));
    expect(await screen.findByText("PO Imported Successfully")).toBeInTheDocument();
    expect(imported()).toEqual([
      {
        poNumber: "PO-10",
        containerNumber: "MSKU10",
        importDate: "2026-12-02",
        currency: "USD",
        supplierId: 4,
        lines: [line],
        charges: { ...charges, freight: 100, discount: 5 },
      },
    ]);
    await page.user.click(screen.getByTestId("button-view-po"));
    expect(page.path()).toBe("/containers");
  });

  it("cannot import until every item and the supplier are matched", async () => {
    const { page, card, imported } = await uploadDraft({
      lines: [line, unmatched],
      supplierId: null,
      unresolvedSupplier: true,
    });
    expect(card.getByText("1 unresolved")).toBeInTheDocument();
    expect(card.getByText(/1 item\(s\) still need to be mapped/)).toBeInTheDocument();
    const button = screen.getByTestId("button-confirm-po-import");
    await page.user.click(screen.getByTestId("select-item-1"));
    await page.user.click(await screen.findByRole("option", { name: "Shirts (SH)" }));
    expect(card.queryByText(/still need to be mapped/)).not.toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(card.getByText(/select a supplier/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("select-supplier"));
    await page.user.click(await screen.findByRole("option", { name: "Bestex" }));
    await page.user.click(button);
    await waitFor(() => expect(imported()).toHaveLength(1));
    expect(imported()[0]).toMatchObject({
      supplierId: 5,
      lines: [line, { ...unmatched, stockItemId: 2, stockItemName: "Shirts", itemName: "Shirts" }],
    });
  });

  it("sends nothing when dismissed", async () => {
    const { page, imported } = await uploadDraft();
    await page.user.click(screen.getByTestId("button-dismiss-po-import"));
    expect(screen.queryByTestId("po-import-draft-card")).not.toBeInTheDocument();
    expect(imported()).toEqual([]);
  });

  it("explains a file that could not be read", async () => {
    const { page } = await openChat({
      api: (api) => api.post(PARSE, respond(400, { message: "File has no data rows" })),
    });
    await page.user.upload(screen.getByTestId("input-po-file"), new File(["x"], "po.csv", { type: "text/csv" }));
    expect(await screen.findByText("Could not parse file")).toBeInTheDocument();
    expect(screen.getByText("File has no data rows")).toBeInTheDocument();
    expect(screen.getByTestId("button-upload-po-file")).toBeEnabled();
  });

  it("shows why an import was refused and lets it be tried again", async () => {
    let answer = respond(409, { message: "PO-9 already exists" });
    const { page, imported } = await uploadDraft({}, { api: (api) => api.post(IMPORT, () => answer) });
    await page.user.click(screen.getByTestId("button-confirm-po-import"));
    expect(await screen.findByText("PO-9 already exists")).toBeInTheDocument();
    answer = respond(200, result);
    await page.user.click(screen.getByTestId("button-confirm-po-import"));
    expect(await screen.findByText("PO Imported Successfully")).toBeInTheDocument();
    expect(imported()).toHaveLength(2);
  });
});

describe("Companies that also work in Kwacha", () => {
  const zmw = { currency: { base: "USD", display: "ZMW", rate: 25 } };
  const pick = async (user: Awaited<ReturnType<typeof uploadDraft>>["page"]["user"], name: RegExp) => {
    await user.click(screen.getByTestId("select-po-draft-currency"));
    await user.click(await screen.findByRole("option", { name }));
  };

  it("makes the user confirm dollars before importing", async () => {
    const { page, imported } = await uploadDraft({}, zmw);
    expect(screen.getByTestId("button-confirm-po-import")).toBeDisabled();
    await pick(page.user, /^USD/);
    await page.user.click(screen.getByTestId("button-confirm-po-import"));
    await waitFor(() => expect(imported()).toHaveLength(1));
    expect(imported()[0]).toMatchObject({ currency: "USD", currencyConfirmed: true });
    expect(imported()[0]).not.toHaveProperty("exchangeRate");
  });

  it("imports Kwacha at the approved rate of the import date", async () => {
    const { page, imported } = await uploadDraft({}, { ...zmw, api: (api) => api.get(RATE, { rate: "26.10" }) });
    await pick(page.user, /^ZMW/);
    await page.user.click(screen.getByTestId("button-confirm-po-import"));
    await waitFor(() => expect(imported()).toHaveLength(1));
    expect(imported()[0]).toMatchObject({ currency: "ZMW", currencyConfirmed: true, exchangeRate: "26.10" });
    const lookup = page.api.callsTo("GET", RATE).at(-1);
    expect(Object.fromEntries(lookup?.query ?? [])).toEqual({
      fromCurrency: "USD",
      toCurrency: "ZMW",
      asOf: "2026-12-01",
    });
  });

  it.each([
    ["there is no approved rate", "2026-12-01", respond(200, null), /approved historical USD\/ZMW rate is required/],
    ["the rate cannot be read", "2026-12-01", respond(500, null), /Could not verify the approved/],
    ["the purchase has no date", "", respond(200, { rate: "26" }), /dated native Kwacha purchase/],
  ])("does not import Kwacha when %s", async (_reason, importDate, rate, message) => {
    const { page, imported } = await uploadDraft({ importDate }, { ...zmw, api: (api) => api.get(RATE, rate) });
    await pick(page.user, /^ZMW/);
    await page.user.click(screen.getByTestId("button-confirm-po-import"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(imported()).toEqual([]);
  });
});

describe("After importing", () => {
  const EXPORT = "/api/suppliers/4/containers/88/verification-export.xlsx";
  const importWith = async (fields: Partial<POImportResult>, options: ChatOptions = {}) => {
    const chat = await uploadDraft(
      {},
      {
        ...options,
        api: (api) => {
          api.post(IMPORT, { ...result, ...fields });
          options.api?.(api);
        },
      }
    );
    await chat.page.user.click(screen.getByTestId("button-confirm-po-import"));
    await screen.findByText("PO Imported Successfully");
    return chat;
  };

  it("offers one download per proforma and reports a failed one", async () => {
    const { page } = await importWith(
      {
        crossCompany: true,
        availableProformas: [
          { id: 1, reference: "PF-1" },
          { id: 2, reference: "PF-2" },
        ],
      },
      { api: (api) => api.get(EXPORT, respond(500, { message: "No lines" })) }
    );
    expect(screen.getByText(/Cross-company transfer vouchers/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-download-proforma-2"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(page.api.callsTo("GET", EXPORT).map((call) => call.query.get("proformaId"))).toEqual(["2"]);
  });

  it("downloads the only proforma directly", async () => {
    const { page } = await importWith({ availableProformas: [{ id: 7, reference: "PF-7" }] });
    await page.user.click(screen.getByTestId("button-download-verification-excel"));
    await waitFor(() => expect(page.api.callsTo("GET", EXPORT)).toHaveLength(1));
    expect(page.api.callsTo("GET", EXPORT)[0].query.get("proformaId")).toBe("7");
  });
});
