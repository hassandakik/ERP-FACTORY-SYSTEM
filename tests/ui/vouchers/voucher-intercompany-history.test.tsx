/**
 * Linked intercompany payment history inside the normal voucher
 * (client/src/pages/vouchers/IntercompanyVoucherHistory.tsx): the payments made
 * between a Properties company and an ERP company, a link to this company's own
 * voucher, and the coordinated reversal of both sides.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import IntercompanyVoucherHistory from "@/pages/vouchers/IntercompanyVoucherHistory";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const HISTORY = "/api/intercompany-container-trading/payments/pairs/:id/history";
const REVERSE = "/api/intercompany-container-trading/payments/:id/reverse";

function payment(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    status: "confirmed",
    paymentDate: "2026-11-20",
    transferReference: `TRF-${id}`,
    currency: "EUR",
    nativeAmount: "2000.00",
    baseAmount: "2160.00",
    credit: "160.00",
    sourceVoucherId: 300 + id,
    destinationVoucherId: 400 + id,
    ...overrides,
  };
}

/** The ERP company (id 1) is the destination of the pair: Properties company 2 paid it. */
function openHistory(options: RenderPageOptions = {}, history = [payment(5), payment(6, { status: "reversed" })]) {
  return renderPage(
    <IntercompanyVoucherHistory relationshipId={12} companyId={1} sourceCompanyId={2} destinationCompanyId={1} />,
    {
      ...options,
      api: (api) => {
        api.get(HISTORY, { relationshipId: 12, history });
        options.api?.(api);
      },
    }
  );
}

async function expand(page: ReturnType<typeof openHistory>) {
  await page.user.click(screen.getByRole("button", { name: "View linked payment history and reversals" }));
}

describe("Intercompany voucher history", () => {
  it("loads nothing until opened, then lists each linked payment", async () => {
    const page = openHistory();
    expect(page.api.callsTo("GET", HISTORY)).toHaveLength(0);
    await expand(page);
    expect(
      await screen.findByText(/TRF-5 · 2000\.00 EUR · confirmed · Remaining credit: 160\.00 USD/)
    ).toBeInTheDocument();
    expect(page.api.callsTo("GET", HISTORY)[0].path).toBe(
      "/api/intercompany-container-trading/payments/pairs/12/history"
    );
    expect(screen.getByRole("button", { name: "Hide linked payment history and reversals" })).toBeInTheDocument();
  });

  it("links to this ERP company's own payment voucher", async () => {
    const page = openHistory();
    await expand(page);
    const links = await screen.findAllByRole("link", { name: "Open voucher" });
    expect(links[0]).toHaveAttribute("href", "/voucher-detail/405");
  });

  it("offers a reversal only for confirmed payments", async () => {
    const page = openHistory();
    await expand(page);
    await screen.findByText(/TRF-6/);
    expect(screen.getAllByRole("button", { name: "Reverse both" })).toHaveLength(1);
  });

  it("posts the coordinated reversal with both confirmations and the reason", async () => {
    const page = openHistory({ api: (api) => api.post(REVERSE, { ok: true }) });
    await expand(page);
    await page.user.click(await screen.findByRole("button", { name: "Reverse both" }));
    const form = screen.getByTestId("normal-intercompany-reversal");
    expect(within(form).getByText("Reverse payment #5 in both company ledgers")).toBeInTheDocument();
    const post = within(form).getByRole("button", { name: "Post coordinated reversal" });
    expect(post).toBeDisabled();

    await page.user.clear(within(form).getByLabelText("Reversal date"));
    await page.user.type(within(form).getByLabelText("Reversal date"), "2026-11-28");
    await page.user.type(within(form).getByLabelText("Reversal reason"), "  Bank returned the transfer ");
    await page.user.click(within(form).getByRole("checkbox", { name: "Properties receipt actually reversed" }));
    expect(post).toBeDisabled();
    await page.user.click(within(form).getByRole("checkbox", { name: "Destination ERP payment actually reversed" }));
    await page.user.click(post);

    await waitFor(() => expect(page.sent("POST", REVERSE)).toHaveLength(1));
    expect(page.api.callsTo("POST", REVERSE)[0].path).toBe("/api/intercompany-container-trading/payments/5/reverse");
    expect(page.sent("POST", REVERSE)[0]).toEqual({
      requestKey: expect.any(String),
      reversalDate: "2026-11-28",
      reason: "Bank returned the transfer",
      confirmedSourceReversal: true,
      confirmedDestinationReversal: true,
    });
    expect(await screen.findByText("Both linked payment vouchers reversed together")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("normal-intercompany-reversal")).toBeNull());
  });

  it("keeps the reversal closed to a short reason and sends nothing", async () => {
    const page = openHistory();
    await expand(page);
    await page.user.click(await screen.findByRole("button", { name: "Reverse both" }));
    const form = screen.getByTestId("normal-intercompany-reversal");
    await page.user.type(within(form).getByLabelText("Reversal reason"), "no");
    await page.user.click(within(form).getByRole("checkbox", { name: "Properties receipt actually reversed" }));
    await page.user.click(within(form).getByRole("checkbox", { name: "Destination ERP payment actually reversed" }));
    expect(within(form).getByRole("button", { name: "Post coordinated reversal" })).toBeDisabled();
    await page.user.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("normal-intercompany-reversal")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("reports a reversal the server refuses", async () => {
    const page = openHistory({
      api: (api) => api.post(REVERSE, respond(409, { message: "The destination payment is in a closed period." })),
    });
    await expand(page);
    await page.user.click(await screen.findByRole("button", { name: "Reverse both" }));
    const form = screen.getByTestId("normal-intercompany-reversal");
    await page.user.type(within(form).getByLabelText("Reversal reason"), "Duplicate");
    await page.user.click(within(form).getByRole("checkbox", { name: "Properties receipt actually reversed" }));
    await page.user.click(within(form).getByRole("checkbox", { name: "Destination ERP payment actually reversed" }));
    await page.user.click(within(form).getByRole("button", { name: "Post coordinated reversal" }));
    expect(await screen.findByText("Paired reversal not posted")).toBeInTheDocument();
    expect(screen.getByText("The destination payment is in a closed period.")).toBeInTheDocument();
    expect(screen.getByTestId("normal-intercompany-reversal")).toBeInTheDocument();
  });

  it("says when the pair has no linked payments", async () => {
    const page = openHistory({}, []);
    await expand(page);
    expect(await screen.findByText("No linked payments recorded for this company pair.")).toBeInTheDocument();
  });

  it("shows why the history cannot load", async () => {
    const page = openHistory({
      api: (api) => api.get(HISTORY, respond(403, { message: "Only the paired companies can see this history." })),
    });
    await expand(page);
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the paired companies can see this history.");
  });

  it("says it is loading while the history is fetched", async () => {
    const page = openHistory({ api: (api) => api.get(HISTORY, () => new Promise<object>(() => undefined)) });
    await expand(page);
    expect(await screen.findByText("Loading linked vouchers…")).toBeInTheDocument();
  });
});
