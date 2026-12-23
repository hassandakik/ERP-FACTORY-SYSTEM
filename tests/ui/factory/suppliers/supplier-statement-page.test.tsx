/** Supplier intel: the multi-currency statement and the usage report of the company in use. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactorySupplierReport from "@/pages/factory/FactorySupplierReport";
import FactorySupplierStatement from "@/pages/factory/supplier-statement/FactorySupplierStatement";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, readWorkbook } from "../downloads";

const SUPPLIERS = "/api/factory/suppliers";
const STATEMENT = `${SUPPLIERS}/9/statement`;
const REPORT = "/api/factory/reports/supplier-usage";
const container = (id: number, extra: object = {}) => ({
  id,
  containerNumber: `C-${id}`,
  date: "2026-01-05",
  origin: "Italy",
  status: "OTW",
  actualReceivedKg: null,
  totalKg: "100",
  ratePerKg: "2",
  value: "200",
  finalPayableAmount: null,
  commissionAmount: "4",
  commissionCurrencyCode: null,
  ...extra,
});
const group = (currencyCode: string, netPayable: string, containers: object[]) => ({
  currencyCode,
  containers,
  totalKg: "100",
  totalValue: "200",
  totalCommission: "10",
  remainingCommission: "0",
  totalDirectCommission: "10",
  totalPaid: "50",
  netPayable,
  totalOwed: "200",
});
const FULL = {
  currencyGroups: [
    group("EUR", "140", [
      container(1),
      container(2, { finalPayableAmount: "260", totalCommission: "10", commissionCurrencyCode: "EUR", date: null }),
      container(3, { finalPayableAmount: "90", totalCommission: "0", commissionAmount: null }),
    ]),
    group("USD", "30", [container(4)]),
    group("AUD", "-20", [container(5)]),
  ],
  summary: { totalBrokerCommission: "12" },
  brokerContainers: [
    { id: 7, containerNumber: "B-7", supplierName: null, arrivalDate: null, status: "OTW", commissionAmount: "12" },
  ],
};
const open = (Page: React.ComponentType, options: RenderPageOptions = {}) =>
  renderPage(<Page />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api
        .get(SUPPLIERS, [
          { id: 9, name: "Mill" },
          { id: 10, name: "Quiet" },
        ])
        .get(STATEMENT, FULL)
        .get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Factory",
        });
      options.api?.(api);
    },
  });
async function pick(page: ReturnType<typeof open>, name: string) {
  const picker = screen.getByRole("combobox", { name: "Supplier" });
  await waitFor(() => expect(picker).toBeEnabled());
  await page.user.click(picker);
  await page.user.click(await screen.findByRole("option", { name }));
}

describe("Supplier statement", () => {
  it("opens for the company in use and estimates what is outstanding in USD", async () => {
    const page = open(FactorySupplierStatement);
    expect(await screen.findByText("Select a supplier to view their statement.")).toBeInTheDocument();
    await pick(page, "Mill");
    expect(await screen.findByTestId("badge-currency-EUR")).toBeInTheDocument();
    expect(screen.getByTestId("text-estimated-usd-total")).toHaveTextContent("30 USD");
    fireEvent.change(screen.getByLabelText("1 EUR = USD"), { target: { value: "1.5" } });
    fireEvent.change(screen.getByLabelText("1 AUD = USD"), { target: { value: "0.5" } });
    expect(screen.getByTestId("text-estimated-usd-total")).toHaveTextContent("240 USD");
    expect(screen.getByText("≈ 210 USD")).toBeInTheDocument();
    expect(screen.getByTestId("row-broker-container-7")).toHaveTextContent("B-7——OTW12USD");
  });

  it("saves each currency and the earned commission on its own sheet", async () => {
    const saved = captureDownloads();
    const page = open(FactorySupplierStatement);
    await pick(page, "Mill");
    await page.user.click(await screen.findByTestId("button-export-supplier-statement"));
    await page.user.click((await screen.findAllByRole("menuitem", { name: /Excel/ }))[0]);
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    const sheets = await readWorkbook(saved[0]);
    expect(Object.keys(sheets)).toEqual(
      expect.arrayContaining(["EUR Containers", "USD Containers", "AUD Containers", "Commission Earned"])
    );
    const rows = sheets["EUR Containers"].map((cells) => cells.join("|"));
    expect(rows.find((line) => line.includes("C-1"))).toContain("200|4|USD|est.|200|est.");
    expect(rows.find((line) => line.includes("C-2"))).toContain("200|10|EUR|canonical|260|all-in");
    expect(sheets["Commission Earned"].flat()).toContain("B-7");
  }, 60_000);

  it("hides the estimate from a viewer and says when there are no containers", async () => {
    const page = open(FactorySupplierStatement, {
      role: "View Only",
      api: (api) => api.get(`${SUPPLIERS}/10/statement`, { currencyGroups: [], brokerContainers: [] }),
    });
    await pick(page, "Mill");
    await screen.findByTestId("badge-currency-EUR");
    expect(screen.queryByTestId("text-estimated-usd-total")).toBeNull();
    await pick(page, "Quiet");
    expect(await screen.findByText("No containers found for this supplier.")).toBeInTheDocument();
  });

  it("offers a retry when the suppliers or the statement cannot be loaded", async () => {
    let suppliers: object = respond(500, {});
    let statement: object = respond(500, {});
    const page = open(FactorySupplierStatement, {
      api: (api) => api.get(SUPPLIERS, () => suppliers).get(STATEMENT, () => statement),
    });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    suppliers = [{ id: 9, name: "Mill" }];
    await page.user.click(retry);
    await pick(page, "Mill");
    const again = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    statement = FULL;
    await page.user.click(again);
    expect(await screen.findByTestId("badge-currency-EUR")).toBeInTheDocument();
  });
});

describe("Supplier usage report", () => {
  it("is made for the chosen supplier or for all of them", async () => {
    let answer: object = respond(500, { message: "Report failed" });
    captureDownloads();
    const page = open(FactorySupplierReport, { api: (api) => api.post(REPORT, () => answer) });
    await pick(page, "Mill");
    await page.user.click(screen.getByTestId("button-export-pdf"));
    expect(await screen.findByText("Report failed")).toBeInTheDocument();
    answer = new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
    await pick(page, "All Suppliers");
    await waitFor(() => expect(screen.getByTestId("button-export-excel")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-export-excel"));
    expect(await screen.findByText("Report generated successfully")).toBeInTheDocument();
    const [first, second] = page.sent("POST", REPORT);
    expect(first).toMatchObject({ companyId: page.session.company.id, supplierId: 9, format: "pdf" });
    expect(second).toMatchObject({ companyId: page.session.company.id, format: "excel" });
    expect(second).not.toHaveProperty("supplierId");
  });

  it("cannot be made by a viewer, and says when suppliers could not be loaded", async () => {
    let suppliers: object = respond(500, {});
    const page = open(FactorySupplierReport, {
      role: "View Only",
      api: (api) => api.get(SUPPLIERS, () => suppliers),
    });
    const alert = await screen.findByRole("alert", {}, { timeout: 5000 });
    expect(alert).toHaveTextContent("Suppliers could not be loaded");
    expect(screen.getByTestId("button-export-pdf")).toBeDisabled();
    suppliers = [{ id: 9, name: "Mill" }];
    await page.user.click(within(alert).getByRole("button", { name: "Try again" }));
    await pick(page, "Mill");
    expect(page.writes()).toEqual([]);
  });
});
