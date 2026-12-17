/**
 * Invoice container tracking (rows, costs, ETAs, links, search, empty / error
 * states) and correcting a finalized container's REFs (exact request, validation
 * with nothing sent, refused corrections).
 */
import React from "react";
import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import FactoryContainerTracking from "@/pages/factory/production-intel-hub/FactoryContainerTracking";
import { FinalizedContainerReferenceDialog } from "@/pages/factory/invoice-detail-bilingual/FinalizedContainerReferenceDialog";
import type { OrderDetail } from "@/pages/factory/factoryinvoicedetail/types";
import { renderPage, respond, type RenderedPage } from "../../pageHarness";
import type { FakeHandler } from "../../fakeApi";

const TRACKING = "/api/factory/invoice-container-tracking";
const ROWS = [
  {
    id: 1,
    invoiceNumber: "INV-201",
    containerNumber: "MSKU-201",
    status: "FINALIZED",
    grandTotal: "15250.5",
    orderDate: "2026-11-01",
    customerName: "Kasama Traders",
    eta: "2026-12-15T00:00:00.000Z",
    trackingLink: "track.example.com/MSKU-201",
    containerStatus: null,
  },
  {
    id: 2,
    invoiceNumber: null,
    containerNumber: "TGHU-202",
    status: "VERIFIED",
    grandTotal: null,
    orderDate: "2026-11-02",
    customerName: null,
    eta: null,
    trackingLink: "https://carrier.example.com/t/202",
    containerStatus: null,
  },
  { id: 3, invoiceNumber: "INV-203", containerNumber: "OOLU-203", status: "DRAFT", grandTotal: "10", eta: null },
];

describe("Invoice container tracking", () => {
  it("filters containers by invoice status without offering cost and narrows the count", async () => {
    const page = renderPage(<FactoryContainerTracking />, {
      appMode: "factory",
      api: (api) => api.get(TRACKING, ROWS),
    });
    await screen.findByTestId("row-container-tracking-1");
    expect(screen.queryByTestId("container-tracking-desktop-cost")).toBeNull();

    await page.user.click(screen.getByTestId("container-tracking-desktop-status"));
    const picker = await screen.findByRole("dialog", { name: "Invoice Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Verified" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.queryByTestId("row-container-tracking-1")).toBeNull();
    expect(screen.getByTestId("row-container-tracking-2")).toBeInTheDocument();
    expect(screen.getByText("1 container")).toBeInTheDocument();
    expect(screen.getByTestId("container-tracking-filtered")).toHaveTextContent("Showing 1 of 3");
    expect(page.writes()).toEqual([]);
  });

  it("lists containers with cost, ETA, status and tracking links, and searches them", async () => {
    const page = renderPage(<FactoryContainerTracking />, {
      appMode: "factory",
      api: (api) => api.get(TRACKING, ROWS),
    });
    const first = await screen.findByTestId("row-container-tracking-1");
    expect(first).toHaveTextContent("1MSKU-201Kasama TradersINV-201$15,250.515/12/26Finalized");
    expect(within(first).getByRole("link", { name: "track.example.com/MSKU-201" })).toHaveAttribute(
      "href",
      "https://track.example.com/MSKU-201"
    );
    const second = screen.getByTestId("row-container-tracking-2");
    expect(second).toHaveTextContent("2TGHU-202————Verified");
    expect(within(second).getByRole("link")).toHaveAttribute("href", "https://carrier.example.com/t/202");
    expect(screen.getByTestId("text-invoice-status-3")).toHaveTextContent("DRAFT");
    expect(screen.getByText("3 containers")).toBeInTheDocument();

    await page.user.type(screen.getByTestId("input-tracking-search"), "kasama");
    expect(screen.getByText("1 container")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-tracking-search"), " nobody");
    expect(screen.getByText("No containers match your search")).toBeInTheDocument();
  });

  it("explains an empty list, and retries a failed one", async () => {
    let calls = 0;
    const page = renderPage(<FactoryContainerTracking />, {
      appMode: "factory",
      api: (api) =>
        api.get(TRACKING, () => {
          calls += 1;
          return calls === 1 ? respond(500, { message: "down" }) : [];
        }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("No verified or finalized invoices with a container number yet")
    ).toBeInTheDocument();
  });
});

const ORDER = {
  id: 77,
  companyId: 1,
  customerId: 40,
  orderDate: "2026-11-01",
  status: "FINALIZED",
  invoiceNumber: "INV-077",
  subtotalBales: "900",
  freightAmount: "0",
  otherChargesTotal: "0",
  grandTotal: "900.00",
  totalQtyBales: 3,
  customerName: "Kasama Traders",
  customerCode: "KT",
  containerNumber: "MSKU-077",
  lines: [],
  bales: [
    {
      id: 1,
      baleId: 501,
      baleReference: "REF-501",
      locationId: 1,
      weight: 45,
      articleCode: "CR-01",
      baleName: "Cream Rugs",
      priceUsed: 300,
    },
  ],
  charges: [],
} satisfies OrderDetail;

const APPLY = "/api/factory/finalized-sale-returns/apply";

async function openRefs(reply: FakeHandler): Promise<{ page: RenderedPage; dialog: HTMLElement }> {
  const page = renderPage(<FinalizedContainerReferenceDialog order={ORDER} />, {
    appMode: "factory",
    api: (api) => api.post(APPLY, reply),
  });
  await page.user.click(screen.getByTestId("button-edit-finalized-refs"));
  const dialog = await screen.findByRole("dialog", { name: "Correct finalized container" });
  return { page, dialog };
}

describe("Correcting a finalized container's REFs", () => {
  it("adds a REF at a manual price once the reason is given and confirmed", async () => {
    const { page, dialog } = await openRefs({ reference: "REF-900", originalTotal: "900.00", revisedTotal: "1210.00" });
    expect(dialog).toHaveTextContent("MSKU-077 · 3 REFs · Total 900.00");
    const save = within(dialog).getByTestId("button-save-finalized-ref");
    await page.user.type(within(dialog).getByLabelText("Bale reference / barcode"), " REF-900 ");
    await page.user.type(within(dialog).getByLabelText("Unit selling price (optional)"), "310.5");
    await page.user.type(within(dialog).getByLabelText("Reason"), "Late");
    await page.user.click(within(dialog).getByRole("checkbox"));
    expect(save).toBeDisabled();
    await page.user.type(within(dialog).getByLabelText("Reason"), " add");
    expect(within(dialog).getByRole("checkbox")).not.toBeChecked();
    await page.user.click(within(dialog).getByRole("checkbox", { name: /belongs in the container/ }));
    await page.user.clear(within(dialog).getByLabelText("Unit selling price (optional)"));
    await page.user.type(within(dialog).getByLabelText("Unit selling price (optional)"), "3.1234567");
    await page.user.click(within(dialog).getByRole("checkbox"));
    expect(save).toBeDisabled();
    expect(page.writes()).toEqual([]);

    await page.user.clear(within(dialog).getByLabelText("Unit selling price (optional)"));
    await page.user.type(within(dialog).getByLabelText("Unit selling price (optional)"), "310.5");
    await page.user.click(within(dialog).getByRole("checkbox"));
    await page.user.click(save);
    expect(await screen.findByText("REF added to finalized invoice")).toBeInTheDocument();
    expect(screen.getByText("REF-900 · Invoice total: 900.00 → 1210.00")).toBeInTheDocument();
    expect(page.sent("POST", APPLY)).toEqual([
      {
        orderId: 77,
        expectedTotal: "900.00",
        reason: "Late add",
        confirmReturn: true,
        referenceCorrection: { action: "add", reference: "REF-900", expectedQty: 3, unitPrice: "310.5" },
      },
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("returns a matched REF to stock, and shows a refused correction", async () => {
    const { page, dialog } = await openRefs(respond(409, { message: "Invoice total changed" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Remove REF" }));
    expect(within(dialog).queryByLabelText("Unit selling price (optional)")).not.toBeInTheDocument();
    await page.user.type(within(dialog).getByLabelText("Bale reference / barcode"), "ref-501");
    expect(within(dialog).getByText("Cream Rugs · 45 kg · 300")).toBeInTheDocument();
    await page.user.type(within(dialog).getByLabelText("Reason"), "Damaged bale");
    await page.user.click(within(dialog).getByRole("checkbox", { name: /returned to stock/ }));
    await page.user.click(within(dialog).getByRole("button", { name: "Remove REF & update invoice" }));
    expect(await screen.findByText("Invoice total changed")).toBeInTheDocument();
    expect(page.sent("POST", APPLY)).toEqual([
      {
        orderId: 77,
        expectedTotal: "900.00",
        reason: "Damaged bale",
        confirmReturn: true,
        referenceCorrection: { action: "remove", reference: "ref-501", expectedQty: 3 },
      },
    ]);
    await page.user.click(within(dialog).getByRole("button", { name: "Add REF" }));
    expect(within(dialog).getByLabelText("Bale reference / barcode")).toHaveValue("");
  });
});
