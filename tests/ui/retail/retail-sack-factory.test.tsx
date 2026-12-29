/** Sack Management: finding a dispatched Factory bale, reserving it and importing it; and a whole Factory invoice. */
import ExcelJS from "exceljs";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Candidate } from "@/pages/retail/useBaleSearch";
import { FactorySackIntakeLookup } from "@/pages/retail/FactorySackIntakeLookup";
import { renderPage, respond, type RenderedPage } from "../pageHarness";
import {
  WithFactory,
  SUPPLIER,
  RECEIVING,
  RETAIL_COMPANY,
  answer,
  openExternalDraft,
  openSacks,
  sack,
  SACKS,
} from "./retail-sack-page";

const CANDIDATES = `${SACKS}/factory-candidates`;
const LINK = `${SACKS}/factory-link`;
const bale: Candidate = {
  factoryCompanyId: 11,
  baleId: 10,
  baleReference: "BALE-10",
  productName: "Mixed shirts",
  orderChargeCost: "2.00",
  orderChargeFingerprint: "charges-1",
  goodsCost: "18.00",
  billableChargeCost: "2.00",
  discountCost: "0.00",
  payableCost: "20.00",
  orderId: 31,
  dispatchId: 44,
  financialId: 50,
  revision: 2,
  sourceFingerprint: "source-1",
  customerId: 60,
  customerName: "Shop (Retail)",
};

async function findBale(page: RenderedPage, reference: string) {
  await page.user.selectOptions(screen.getByLabelText(/factory company/i), "Sorting plant");
  const input = screen.getByLabelText(/exact bale reference/i);
  await page.user.clear(input);
  await page.user.type(input, reference);
  await page.user.click(screen.getByRole("button", { name: "Find bale" }));
}

describe("Factory bale lookup", () => {
  it("is absent from Sack Management along with reservations", async () => {
    await openSacks([sack({ status: "pending" })]);
    await screen.findByRole("button", { name: "EXT-8" });
    expect(
      screen.queryByText(/find dispatched factory bale|reserved factory bale|no factory reservations/i)
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "External supplier" })).toBeNull();
    expect(screen.getByLabelText("Import commercial invoice by sack")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Find bale" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Import sack / save draft" })).toBeNull();
  });
  function lookup(onReserved: (id: number) => void, reply: () => object, result: object) {
    return renderPage(
      <WithFactory>
        <FactorySackIntakeLookup
          companyId={7}
          suppliers={[SUPPLIER]}
          locations={[RECEIVING]}
          disabled={false}
          onReserved={onReserved}
        />
      </WithFactory>,
      {
        role: "Owner",
        confirmHost: true,
        company: RETAIL_COMPANY,
        api: (api) => {
          api.get(CANDIDATES, reply);
          api.post(LINK, result);
        },
      }
    );
  }
  it("reserves only after confirmation when used independently", async () => {
    const ids: number[] = [];
    const page = lookup(
      (id) => ids.push(id),
      () => [bale],
      { destinationReservationId: 70 }
    );
    await findBale(page, " BALE-10 ");
    await page.user.click(await screen.findByRole("button", { name: /BALE-10.*Mixed shirts/ }));
    expect(screen.getByText(/Shop \(Retail\)/)).toBeInTheDocument();
    const reserve = screen.getByRole("button", { name: "Reserve for Retail" });
    expect(reserve).toBeDisabled();
    await page.user.selectOptions(screen.getByLabelText(/retail supplier/i), "Atlas Textile");
    await page.user.selectOptions(screen.getByLabelText(/receiving location/i), "Receiving");
    await page.user.click(reserve);
    await answer(page, "Reserve this dispatched bale?", "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(reserve);
    await answer(page, "Reserve this dispatched bale?", "Reserve bale");

    await waitFor(() => expect(ids).toEqual([70]));
    expect(page.sent("POST", LINK)).toEqual([
      {
        factoryCompanyId: 11,
        customerId: 60,
        supplierId: 2,
        receivingLocationId: 5,
        orderId: 31,
        dispatchId: 44,
        baleId: 10,
        expectedRevision: 2,
        expectedSourceFingerprint: "source-1",
        expectedPayableCost: "20.00",
        expectedOrderChargeFingerprint: "charges-1",
        confirmCounterparty: true,
      },
    ]);
  });
  it("can be searched again after nothing matched, and shows why a search or a reservation failed", async () => {
    let reply: object = [];
    const page = lookup(
      () => undefined,
      () => reply,
      respond(409, { message: "Bale was just reserved" })
    );
    await findBale(page, "BALE-10");
    expect(await screen.findByText(/no unreserved.*match/i)).toBeInTheDocument();
    reply = respond(500, { message: "Factory is offline" });
    await page.user.click(screen.getByRole("button", { name: "Find bale" }));
    expect(await screen.findByText("Factory is offline")).toBeInTheDocument();
    reply = [bale];
    await page.user.click(await screen.findByRole("button", { name: "Find bale" }));
    await page.user.click(await screen.findByRole("button", { name: /BALE-10.*Mixed shirts/ }));
    await page.user.selectOptions(screen.getByLabelText(/retail supplier/i), "2");
    await page.user.selectOptions(screen.getByLabelText(/receiving location/i), "5");
    await page.user.click(screen.getByRole("button", { name: "Reserve for Retail" }));
    await answer(page, "Reserve this dispatched bale?", "Reserve bale");
    expect(await screen.findByText(/Bale was just reserved/)).toBeInTheDocument();
  });
});

describe("a commercial invoice", () => {
  const rows = [
    ["Commercial Invoice"],
    ["", "", "", "", "", "", "Invoice No.", "", "TEST-100"],
    ["", "", "", "", "", "", "Date", "", "2026-01-01"],
    ["", "", "", "", "", "", "Status", "", "FINALIZED"],
    ["#", "Article Code", "Product", "Category", "Qty", "Wt/Bale", "Total Wt", "Price/Bale", "Total"],
    [1, "ART1", "Example A", "Category A", 2, 20, 40, 50, 100],
    ["", "", "Totals", "", 2, "", 40, "", 100],
    ["", "", "", "", "", "", "", "Subtotal", 100],
    ["", "", "", "", "", "", "", "DUTIES + TRANSPORT", 18],
    ["", "", "", "", "", "", "", "Grand Total", 118],
  ];
  async function invoiceFile() {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Invoice").addRows(rows);
    return new File([new Uint8Array(await workbook.xlsx.writeBuffer())], "invoice.xlsx");
  }
  const costs = (fields: object = {}) =>
    ["TEST-100-001", "TEST-100-002"].map((barcode) => ({
      article: "ART1",
      barcode,
      amount: "30.00",
      fallback: false,
      total: "118.00",
      charges: "5.00",
      ...fields,
    }));
  async function loadInvoice(page: RenderedPage) {
    await page.user.upload(screen.getByLabelText("Import commercial invoice by sack"), await invoiceFile());
    return screen.findByRole("textbox", { name: "Barcode for sack 1" });
  }

  it("is imported as one sack per bale with its landed cost and the Factory's own cost", async () => {
    const sacks = [sack({ operationId: 1, sackReference: "OLD" })];
    const page = await openExternalDraft(sacks, {
      api: (api) => {
        api.get(CANDIDATES, costs());
        api.post(SACKS, () => {
          sacks.unshift(sack({ sackReference: "TEST-100-001" }));
          return { operationId: 8, count: 2 };
        });
      },
    });
    const barcode = await loadInvoice(page);
    const row = barcode.closest("tr");
    await waitFor(() => expect(row).toHaveTextContent("USD 32.5030.00 + 2.50"));
    expect(row).toHaveTextContent("USD 59.00");
    await page.user.clear(barcode);
    expect(await screen.findByText(/unique|barcode/i, { selector: "[role=alert]" })).toBeInTheDocument();
    await page.user.type(barcode, "MY-1");
    const save = screen.getByRole("button", { name: "Import 2 separate sacks" });
    expect(save).toBeDisabled();
    await page.user.selectOptions(screen.getByLabelText("Supplier"), "2");
    await page.user.selectOptions(screen.getByLabelText("Receiving location"), "5");
    await page.user.click(save);
    expect(await screen.findByText(/^2 sacks saved/)).toBeInTheDocument();
    expect(page.sent("POST", SACKS)).toEqual([
      expect.objectContaining({
        sourceType: "external_invoice",
        supplierId: 2,
        locationId: 5,
        invoiceReference: "TEST-100",
        invoiceDate: "2026-01-01",
        subtotalCents: 10000,
        chargesCents: 1800,
        totalCents: 11800,
        sacks: [
          expect.objectContaining({ sackReference: "MY-1", articleCode: "ART1" }),
          expect.objectContaining({ sackReference: "TEST-100-002", articleCode: "ART1" }),
        ],
      }),
    ]);
  });

  it.each([
    [
      "marks a catalogue cost and subtracts a discount",
      costs({ fallback: true, charges: "-5.00" }),
      "30.00 (catalogue*) − 2.50",
    ],
    ["shows none when the invoice total differs", costs({ total: "117.00" }), "—"],
    [
      "shows none when the two bales cost differently",
      [costs()[0], { ...costs()[1], barcode: "x", amount: "31.00" }].map((r) => ({ ...r, barcode: "other" })),
      "—",
    ],
    ["shows none when the barcode belongs to another article", costs({ article: "ART9" }), "—"],
    ["shows none when a discount exceeds the cost", costs({ charges: "-500.00" }), "—"],
    ["shows none when the charges are missing", costs({ charges: "n/a" }), "—"],
    ["says so when the Factory cannot answer", respond(500, { message: "boom" }), "navailable"],
  ])("%s", async (_, reply, text) => {
    const page = await openExternalDraft([], {
      api: (api) => {
        api.get(CANDIDATES, reply);
      },
    });
    const barcode = await loadInvoice(page);
    await waitFor(() =>
      expect(within(barcode.closest("tr") ?? document.body).getAllByRole("cell")[4]).toHaveTextContent(text)
    );
  });

  it("can be cleared, and is refused when it is not an invoice", async () => {
    const page = await openExternalDraft([], {
      api: (api) => {
        api.get(CANDIDATES, []);
      },
    });
    await loadInvoice(page);
    await page.user.click(screen.getByRole("button", { name: /clear invoice/i }));
    expect(screen.queryByRole("textbox", { name: "Barcode for sack 1" })).toBeNull();
    await page.user.upload(
      screen.getByLabelText("Import commercial invoice by sack"),
      new File(["nonsense"], "broken.xlsx")
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import sack / save draft" })).toBeDisabled();
  });
});
