/** Account Migration's two protected routes: handing over a whole statement, and changing a handed-over PO's freight. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LegacyFreightAdjustmentCard } from "@/pages/LegacyFreightAdjustmentCard";
import { StatementHandoverCard } from "@/pages/StatementHandoverCard";
import type { LedgerAccount } from "@shared/schema";
import { renderPage, respond } from "../pageHarness";
import { fill } from "../pageControls";

const HANDOVER = "/api/admin/account-migration/statement-handover";
const FREIGHT = "/api/admin/account-migration/legacy-freight-adjustment";
const account = (id: number, name: string): LedgerAccount => ({ ...({} as LedgerAccount), id, name });
const pair = { srcCompanyId: "13", destCompanyId: "20" };

const handover = {
  digest: "d1",
  sourceCompanyName: "North",
  destinationCompanyName: "South",
  original: { id: 501, code: "T-1", name: "Transit", accountType: "payable" },
  successor: { code: "T-1-S", name: "Transit South" },
  customer: { id: 4, code: "C-4", legalName: "Transit Ltd", successorCode: "C-4-S" },
  balance: { kind: "payable", masterOpening: "10.00", closing: "-75.00" },
  perCurrency: { EUR: { native: "50.00", base: "55.00", lines: 2 }, USD: { native: "20.00", base: "20.00", lines: 1 } },
  liveVoucherIds: [1, 2],
  protectedVoucherCount: 2,
  skippedVoucherIds: [3],
  firstDate: "2025-01-01",
  handoverDate: "2026-01-01",
  freight: { tradeIds: [7], legacyPoCount: 2 },
  lineCount: 3,
};

describe("statement handover", () => {
  const open = (accounts = [account(501, "Transit"), account(502, "Rent")]) =>
    renderPage(<StatementHandoverCard {...pair} accounts={accounts} />, { role: "Developer" });
  type Page = ReturnType<typeof open>;
  const pick = async (page: Page, name: string) => {
    await page.user.click(screen.getByTestId("select-handover-account"));
    await page.user.click(await screen.findByRole("option", { name: new RegExp(name) }));
  };

  it("shows what will be mirrored, and posts it only against the reviewed digest", async () => {
    const page = open();
    page.api.post(`${HANDOVER}/preview`, handover);
    expect(screen.getByRole("button", { name: "Preview handover" })).toBeDisabled();
    await pick(page, "Transit");
    await page.user.click(screen.getByRole("button", { name: "Preview handover" }));
    const box = await screen.findByTestId("handover-preview");
    expect(box).toHaveTextContent("#501 T-1 Transit → South as T-1-S Transit South");
    expect(box).toHaveTextContent("Customer C-4 Transit Ltd → C-4-S");
    expect(box).toHaveTextContent("3 statement lines in 2 vouchers · 2 protected · 1 deleted/optional skipped");
    expect(box).toHaveTextContent("EUR 50.00 (USD 55.00, 2 lines) · USD 20.00 (USD 20.00, 1 lines)");
    expect(box).toHaveTextContent("Freight links: 1 converted trades · 2 legacy POs");

    page.api.post(`${HANDOVER}/execute`, respond(409, { message: "Statement changed since the preview" }));
    await page.user.click(within(box).getByRole("button", { name: "Post handover" }));
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(page.api.callsTo("POST", `${HANDOVER}/execute`)).toEqual([]);
    await page.user.click(within(box).getByRole("button", { name: "Post handover" }));
    await page.user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Post handover" }));
    expect(await screen.findByText("Statement changed since the preview")).toBeInTheDocument();
    expect(screen.queryByTestId("handover-receipt")).toBeNull();

    page.api.post(`${HANDOVER}/execute`, {
      handoverId: 9,
      successorAccountId: 801,
      successorCustomerId: 44,
      pairs: [{}, {}],
    });
    await page.user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Post handover" }));
    expect(await screen.findByTestId("handover-receipt")).toHaveTextContent(
      "Receipt #9: successor account #801, successor customer #44, 2 journal pairs."
    );
    expect(page.sent("POST", `${HANDOVER}/execute`).at(-1)).toEqual({
      srcCompanyId: 13,
      destCompanyId: 20,
      accountId: 501,
      expectedDigest: "d1",
    });
    expect(screen.queryByTestId("handover-preview")).toBeNull();
  });

  it("drops the preview when another account is chosen, and reports a refused preview", async () => {
    const page = open();
    page.api.post(`${HANDOVER}/preview`, { ...handover, customer: null, freight: { tradeIds: [], legacyPoCount: 0 } });
    await pick(page, "Transit");
    await page.user.click(screen.getByRole("button", { name: "Preview handover" }));
    expect(await screen.findByTestId("handover-preview")).not.toHaveTextContent(/Customer|Freight links/);
    await pick(page, "Rent");
    expect(screen.queryByTestId("handover-preview")).toBeNull();
    page.api.post(`${HANDOVER}/preview`, respond(422, { message: "No protected vouchers" }));
    await page.user.click(screen.getByRole("button", { name: "Preview handover" }));
    expect(await screen.findByText("No protected vouchers")).toBeInTheDocument();
  });
});

describe("legacy freight adjustment", () => {
  const preview = {
    digest: "f1",
    poNumber: "PO-77",
    sequence: 2,
    freightBefore: "100.00",
    freightAfter: "120.50",
    delta: "20.50",
    purchaseAccountId: 1,
    childCreditAccountId: 2,
    receivableAccountId: 3,
    successorAccountId: 4,
    successorName: "Freight South",
    postingDate: "2026-02-01",
  };
  it("needs a valid amount, a reason and evidence before it posts", async () => {
    const page = renderPage(<LegacyFreightAdjustmentCard {...pair} />, { role: "Developer" });
    page.api.post(`${FREIGHT}/preview`, respond(422, { message: "PO was not handed over" }));
    const button = screen.getByRole("button", { name: "Preview" });
    const amount = screen.getByTestId("input-freight-after");
    fill(screen.getByTestId("input-freight-po"), "77");
    fill(amount, "120.505");
    expect(button).toBeDisabled();
    fill(amount, "120.50");
    await page.user.click(button);
    expect(await screen.findByText("PO was not handed over")).toBeInTheDocument();

    page.api.post(`${FREIGHT}/preview`, preview);
    await page.user.click(button);
    expect(await screen.findByTestId("freight-preview")).toHaveTextContent(
      "PO-77 adjustment #2: 100.00 → 120.50 (Δ 20.50) on 2026-02-01"
    );
    const post = screen.getByRole("button", { name: "Post adjustment" });
    fill(screen.getByPlaceholderText("Reason"), "Carrier re-billed");
    expect(post).toBeDisabled();
    fill(screen.getByPlaceholderText(/^Document evidence/), "INV-9001");
    page.api.post(`${FREIGHT}/execute`, respond(409, { message: "Reviewed figures changed" }));
    await page.user.click(post);
    expect(await screen.findByText("Reviewed figures changed")).toBeInTheDocument();
    page.api.post(`${FREIGHT}/execute`, { adjustmentId: 31 });
    await page.user.click(post);
    expect(await screen.findByText("Freight adjustment posted")).toBeInTheDocument();
    expect(page.sent("POST", `${FREIGHT}/execute`).at(-1)).toEqual({
      poCompanyId: 13,
      propertiesCompanyId: 20,
      poId: 77,
      freightAfter: "120.50",
      expectedDigest: "f1",
      reason: "Carrier re-billed",
      documentEvidence: "INV-9001",
    });
    await waitFor(() => expect(screen.queryByTestId("freight-preview")).toBeNull());
  });
});
