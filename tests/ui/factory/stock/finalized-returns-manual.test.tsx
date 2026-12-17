/**
 * Finalized Sale Returns → pick an invoice, tick the physically returned bales
 * (grouped by article), and post the return with the exact request; plus the
 * return history and the blocked / refused paths.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { completeReadAnswer } from "../../completeReadStubs";
import { RETURNS, openReturns } from "./returnsFixtures";

const INVOICES = [
  {
    id: 40,
    invoiceNumber: "INV-40",
    containerNumber: "MSKU 1",
    customerName: "Acme Traders",
    grandTotal: "9000",
    quantity: 3,
  },
  { id: 41, invoiceNumber: "INV-41", containerNumber: null, customerName: null, grandTotal: "1500.5", quantity: 1 },
];

const DETAIL = {
  order: { id: 40, invoiceNumber: "INV-40", containerNumber: "MSKU 1", grandTotal: "9000.00", totalQtyBales: 3 },
  blockedReason: null,
  bales: [
    {
      baleId: 101,
      referenceNumber: "R-101",
      articleCode: "LT-1",
      productName: "Ladies Tops",
      priceUsed: "1200.50",
      weightKg: "45",
      status: "SOLD",
    },
    {
      baleId: 102,
      referenceNumber: "R-102",
      articleCode: "LT-1",
      productName: "Ladies Tops",
      priceUsed: "1300",
      weightKg: "47",
      status: "SOLD",
    },
    {
      baleId: 103,
      referenceNumber: "R-103",
      articleCode: null,
      productName: null,
      priceUsed: "800",
      weightKg: "40",
      status: "IN_STOCK",
    },
    {
      baleId: 104,
      referenceNumber: "R-104",
      articleCode: null,
      productName: null,
      priceUsed: "700",
      weightKg: "39",
      status: "RETURNED",
    },
  ],
};

function open(options: { detail?: object; apply?: object } = {}) {
  return openReturns({
    api: (api) => {
      api.get(RETURNS + "/orders", ({ query }) =>
        INVOICES.filter((invoice) => invoice.invoiceNumber.includes(query.get("search")?.toUpperCase() ?? ""))
      );
      api.get(RETURNS + "/orders/40", options.detail ?? DETAIL);
      api.post(
        RETURNS + "/apply",
        options.apply ?? {
          invoiceNumber: "INV-40",
          quantity: 2,
          customerCredit: "2500.5",
          snapshotUpdated: true,
          warning: null,
        }
      );
    },
  });
}

async function pickInvoice(page: RenderedPage) {
  await page.user.click(await screen.findByRole("button", { name: /INV-40 · MSKU 1 · Acme Traders/ }));
  return screen.findByRole("heading", { name: "INV-40 · MSKU 1" });
}

function groupHeader(text: string): HTMLElement {
  return defined(screen.getByText(new RegExp(text)).closest("label"), "...xt(new RegExp(text)).closest('label')");
}

describe("Finalized sale returns", () => {
  it("lists finalized invoices and narrows them by search", async () => {
    const page = open();
    expect(
      await screen.findByRole("button", { name: "INV-41 · No container · Customer1 bales · 1,500.50" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "INV-40 · MSKU 1 · Acme Traders3 bales · 9,000.00" })
    ).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Search invoice / container / customer"), "41");
    await waitFor(() => expect(screen.queryByRole("button", { name: /INV-40/ })).not.toBeInTheDocument());
    expect(
      defined(
        page.api.callsTo("GET", RETURNS + "/orders").at(-1),
        "...o('GET', RETURNS + '/orders') .at(-1)"
      ).query.get("search")
    ).toBe("41");
    await page.user.type(screen.getByLabelText("Search invoice / container / customer"), "9");
    expect(await screen.findByText("No finalized loading found.")).toBeInTheDocument();
  });

  it("returns the ticked bales with their historic price total and the exact request", async () => {
    const page = open();
    await pickInvoice(page);
    expect(screen.getByText("Current invoice total: 9,000.00 · 3 bales")).toBeInTheDocument();
    const tops = groupHeader("Ladies Tops · LT-1");
    expect(tops).toHaveTextContent("Ladies Tops · LT-1 · 2 on invoice0 selected");
    expect(groupHeader("Uncoded · Uncoded")).toHaveTextContent("Uncoded · Uncoded · 2 on invoice0 selected");
    expect(screen.getByText("R-103").closest("label")).toHaveTextContent(
      "R-103800.00 · 40 kgAlready physically in stock"
    );
    expect(
      within(defined(screen.getByText("R-104").closest("label"), "getByText('R-104').closest('label')")).getByRole(
        "checkbox"
      )
    ).toBeDisabled();

    await page.user.click(within(tops).getByRole("checkbox"));
    expect(tops).toHaveTextContent("2 selected");
    await page.user.click(
      within(defined(screen.getByText("R-103").closest("label"), "getByText('R-103').closest('label')")).getByRole(
        "checkbox"
      )
    );
    await page.user.click(
      within(defined(screen.getByText("R-102").closest("label"), "getByText('R-102').closest('label')")).getByRole(
        "checkbox"
      )
    );
    expect(screen.getByText(/bales selected/).textContent).toContain(
      "2 bales selected · Historic bale-price total 2,000.50."
    );

    const apply = screen.getByRole("button", { name: "Return selected bales and adjust invoice" });
    await page.user.type(screen.getByLabelText("Reason"), "Torn");
    await page.user.click(screen.getByRole("checkbox", { name: /These exact bales were physically returned/ }));
    expect(apply).toBeDisabled();
    await page.user.type(screen.getByLabelText("Reason"), " bales");
    await page.user.click(apply);

    await waitFor(() =>
      expect(page.sent("POST", RETURNS + "/apply")).toEqual([
        { orderId: 40, baleIds: [101, 103], reason: "Torn bales", confirmReturn: true, expectedTotal: "9000.00" },
      ])
    );
    expect(await screen.findByText(/Posted 2 returned bales/)).toHaveTextContent(
      "Posted 2 returned bales · invoice reduced by 2,500.50."
    );
    expect(screen.getByText("Return posted")).toBeInTheDocument();
    expect(screen.getByLabelText("Reason")).toHaveValue("");
  });

  it("unticks a whole article group and shows a stock warning from the server", async () => {
    const page = open({
      apply: {
        invoiceNumber: "INV-40",
        quantity: 1,
        customerCredit: "800",
        snapshotUpdated: false,
        warning: "Snapshot not updated",
      },
    });
    await pickInvoice(page);
    const uncoded = groupHeader("Uncoded · Uncoded");
    await page.user.click(within(uncoded).getByRole("checkbox"));
    expect(uncoded).toHaveTextContent("1 selected");
    await page.user.click(within(uncoded).getByRole("checkbox"));
    expect(uncoded).toHaveTextContent("0 selected");
    await page.user.click(within(uncoded).getByRole("checkbox"));
    await page.user.type(screen.getByLabelText("Reason"), "Customer refused");
    await page.user.click(screen.getByRole("checkbox", { name: /These exact bales were physically returned/ }));
    await page.user.click(screen.getByRole("button", { name: "Return selected bales and adjust invoice" }));
    expect(await screen.findByText("Snapshot not updated")).toBeInTheDocument();
    expect(page.sent("POST", RETURNS + "/apply")[0]).toMatchObject({ baleIds: [103] });
  });

  it("locks every bale of a blocked invoice", async () => {
    const page = open({ detail: { ...DETAIL, blockedReason: "Invoice is on a posted dispatch trip" } });
    await pickInvoice(page);
    expect(screen.getByText("Invoice is on a posted dispatch trip")).toBeInTheDocument();
    expect(within(groupHeader("Ladies Tops · LT-1")).getByRole("checkbox")).toBeDisabled();
    expect(
      within(defined(screen.getByText("R-101").closest("label"), "getByText('R-101').closest('label')")).getByRole(
        "checkbox"
      )
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Return selected bales and adjust invoice" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("shows the refusal when the return is blocked by the server", async () => {
    const page = openReturns({
      api: (api) => {
        api.get(RETURNS + "/orders", INVOICES);
        api.get(RETURNS + "/orders/40", DETAIL);
        api.post(RETURNS + "/apply", respond(409, { message: "Invoice total changed" }));
      },
    });
    await pickInvoice(page);
    await page.user.click(
      within(defined(screen.getByText("R-101").closest("label"), "getByText('R-101').closest('label')")).getByRole(
        "checkbox"
      )
    );
    await page.user.type(screen.getByLabelText("Reason"), "Damaged");
    await page.user.click(screen.getByRole("checkbox", { name: /These exact bales were physically returned/ }));
    await page.user.click(screen.getByRole("button", { name: "Return selected bales and adjust invoice" }));
    expect(await screen.findByText("Invoice total changed")).toBeInTheDocument();
    expect(screen.getByText("Return blocked")).toBeInTheDocument();
  });

  it("shows the return history", async () => {
    const returnHistory = [
      {
        returnBatch: "b1",
        invoiceNumber: "INV-40",
        containerNumber: "MSKU 1",
        articleCode: "LT-1",
        productName: "Ladies Tops",
        quantity: 2,
        baleReferences: "R-101, R-102",
        returnedAt: "2026-11-30T10:00:00Z",
        returnedBy: "amina",
        reason: "Torn bales",
      },
    ];
    // The page reads the whole history through the complete-history protocol.
    openReturns({
      api: (api) => api.get(RETURNS + "/history", (request) => completeReadAnswer(request.url, returnHistory)),
    });
    const row = defined(
      (await screen.findByText("R-101, R-102")).closest("tr"),
      "...ByText('R-101, R-102')).closest('tr')"
    );
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual([
      new Date("2026-11-30T10:00:00Z").toLocaleString() + "INV-40 / MSKU 1",
      "Ladies Tops",
      "LT-1",
      "2",
      "R-101, R-102",
      "aminaTorn bales",
    ]);
    expect(screen.queryByText("No returns recorded yet.")).not.toBeInTheDocument();
  });
});
