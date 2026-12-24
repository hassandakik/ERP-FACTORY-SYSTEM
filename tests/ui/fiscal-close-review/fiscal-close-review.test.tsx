/** Fiscal close review: checking a period, signing it, and deciding whether signatures are required. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import FiscalCloseReview from "@/pages/fiscal-close-review/FiscalCloseReview";
import type {
  AuditHistory,
  CloseHistory,
  Readiness,
  ReviewPolicy,
} from "@/pages/fiscal-close-review/FiscalCloseReviewTypes";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const ROOT = "/api/accounting/fiscal-review";

const readiness = (over: Partial<Readiness> = {}): Readiness => ({
  companyId: 1,
  periodStartDate: "2025-01-01",
  periodEndDate: "2025-12-31",
  retainedEarningsAccountId: 30,
  businessDate: "2026-06-15",
  evidenceHash: "abc123",
  reviewedCloseReady: false,
  eligibleForSignoff: true,
  trialBalance: {
    balanced: true,
    differenceUsd: "0.00",
    openingDifferenceUsd: "0.01",
    singleSidedStockDifferenceUsd: "0.00",
    otherDifferenceUsd: "0.00",
    assumedOpeningSides: 0,
  },
  source: {
    postedVouchers: 120,
    postedVoucherLines: 344,
    sourceDigest: "d",
    balancedVoucherErrors: 0,
    missingLedgerTargets: 0,
    nonUsdUntranslatedLines: 0,
    pnlBaseAmountMismatchLines: 0,
    optionalVouchers: 0,
    postingsWithoutActor: 2,
  },
  history: { latestClosedEnd: "2024-12-31", expectedNextStart: "2025-01-01", closedPeriods: [] },
  protections: {
    voucherDateGuardInstalled: true,
    entryDateGuardInstalled: true,
    auditChainInstalled: true,
    openingBalanceGuardInstalled: true,
    reviewMetadataCompanyRlsInstalled: false,
  },
  signoffs: [],
  blockers: [],
  warnings: ["Two postings have no author"],
  certified: false,
  ...over,
});

const policy: ReviewPolicy = {
  companyId: 1,
  enforceReviewedClose: false,
  updatedBy: null,
  updatedAt: null,
  reason: null,
  explicitlyConfigured: false,
};

const history: CloseHistory = {
  reviewedClosures: [
    {
      id: 1,
      fiscal_closure_id: 4,
      closing_voucher_id: 900,
      evidence_hash: "x",
      certified_at: "2025-02-01",
      reviewed_by: "u1",
      accounting_reviewer: "amina",
      owner_reviewer: "karim",
      currently_closed: true,
    },
    {
      id: 2,
      fiscal_closure_id: null,
      closing_voucher_id: 901,
      evidence_hash: "y",
      certified_at: "2024-02-01",
      reviewed_by: "u1",
      accounting_reviewer: "amina",
      owner_reviewer: "karim",
      currently_closed: false,
    },
  ],
};

const audit: AuditHistory = {
  events: [
    {
      id: 1,
      action: "INSERT",
      table_name: "fiscal_review_signoffs",
      record_identifier: null,
      user_id: "u1",
      username: "amina",
      recorded_at: "2025-02-01",
      changes: {},
    },
  ],
};

async function openReview(options: RenderPageOptions = {}) {
  const page = renderPage(<FiscalCloseReview />, {
    ...options,
    api: (api) => {
      api.get(`${ROOT}/equity-accounts`, {
        companyId: 1,
        accounts: [{ id: 30, code: "RE", name: "Retained Earnings" }],
        limit: 200,
      });
      api.get(`${ROOT}/policy`, policy);
      api.get(`${ROOT}/readiness`, readiness());
      api.get(`${ROOT}/history`, history);
      api.get(`${ROOT}/audit`, audit);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
  await screen.findByRole("heading", { name: "Fiscal Period Closing & Audit Review" });
  return page;
}
type Page = Awaited<ReturnType<typeof openReview>>;

async function choosePeriod(page: Page) {
  fireEvent.change(screen.getByLabelText("Period begins"), { target: { value: "2025-01-01" } });
  fireEvent.change(screen.getByLabelText("Period ends"), { target: { value: "2025-12-31" } });
  await page.user.click(screen.getByRole("combobox", { name: "Existing Retained Earnings / Equity account" }));
  await page.user.click(await screen.findByRole("option", { name: /Retained Earnings/ }));
}

describe("checking a period", () => {
  it("asks only once the period and the account are known, then shows the evidence", async () => {
    const page = await openReview();
    expect(screen.getByText(/^Enter both period dates/)).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${ROOT}/readiness`)).toEqual([]);
    await choosePeriod(page);
    expect(await screen.findByText("Evidence fingerprint: abc123")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${ROOT}/readiness`)[0].query.toString()).toBe(
      "periodStartDate=2025-01-01&periodEndDate=2025-12-31&retainedEarningsAccountId=30"
    );
    expect(screen.getByText(/^Source-readiness checks passed/)).toBeInTheDocument();
    expect(screen.getByText("Posted vouchers").parentElement).toHaveTextContent("120");
    expect(screen.getByText("Opening imbalance (USD)").parentElement).toHaveTextContent("0.01");
    expect(screen.getByText("Fiscal review metadata FORCE RLS: Missing / disabled")).toBeInTheDocument();
    expect(screen.getByText("Two postings have no author")).toBeInTheDocument();
    expect(screen.getByText(/^Latest closed period ends 2024-12-31/)).toHaveTextContent("begin 2025-01-01.");
    page.api.get(`${ROOT}/readiness`, readiness({ blockers: ["Trial balance does not balance"] }));
    await page.user.click(screen.getByRole("button", { name: "Refresh financial evidence" }));
    expect(await screen.findByText("Trial balance does not balance")).toBeInTheDocument();
    expect(screen.getByText(/^1 blocking issue\(s\)/)).toBeInTheDocument();
  });

  it("says why nothing can be shown", async () => {
    const page = await openReview({
      api: (api) => {
        api.get(`${ROOT}/readiness`, respond(400, { message: "Period overlaps a closed one" }));
        api.get(`${ROOT}/policy`, respond(403, { message: "Not allowed to read the policy" }));
        api.get(`${ROOT}/history`, respond(500, {}));
        api.get(`${ROOT}/audit`, respond(403, { message: "Audit is for owners" }));
      },
    });
    expect(await screen.findByText("Not allowed to read the policy")).toBeInTheDocument();
    await choosePeriod(page);
    expect(await screen.findByRole("alert")).toHaveTextContent("Period overlaps a closed one");
    await page.user.click(screen.getByRole("button", { name: "Reviewed closures" }));
    expect(await screen.findByText("Fiscal review unavailable")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Audit events" }));
    expect(await screen.findByText("Audit is for owners")).toBeInTheDocument();
    page.unmount();
    await openReview({ api: (api) => api.get(`${ROOT}/equity-accounts`, respond(403)) });
    expect(await screen.findByText("Unable to list existing Equity accounts")).toBeInTheDocument();
  });
});

describe("signing a period", () => {
  const signed = readiness({
    signoffs: [
      {
        id: 8,
        kind: "ACCOUNTING",
        reviewerId: "u1",
        reviewerName: "amina",
        reviewedAt: "2026-06-01",
        note: "Reviewed all balances",
        current: true,
      },
      {
        id: 7,
        kind: "ACCOUNTING",
        reviewerId: "u1",
        reviewerName: "amina",
        reviewedAt: "2026-05-01",
        note: "Older review",
        current: false,
      },
    ],
  });
  async function openSignoffs(page: Page) {
    await choosePeriod(page);
    await page.user.click(screen.getByRole("button", { name: "Independent signoffs" }));
    await screen.findByText("Separate Accounting and Owner authorization");
  }

  it("signs the evidence that was shown, with an explanation", async () => {
    const page = await openReview({
      api: (api) => api.post(`${ROOT}/signoffs`, respond(409, { message: "Evidence changed since it was shown" })),
    });
    await openSignoffs(page);
    const sign = screen.getByRole("button", { name: "Sign current source fingerprint" });
    await page.user.type(screen.getByRole("textbox", { name: "Review evidence / explanation" }), "Too short");
    expect(sign).toBeDisabled();
    await choose(page, screen.getByRole("combobox", { name: "Review capacity" }), "Owner approval (Owner)");
    await fill(screen.getByRole("textbox", { name: "Review evidence / explanation" }), "Reviewed all balances");
    await page.user.click(sign);
    expect(await screen.findByText("Evidence changed since it was shown")).toBeInTheDocument();
    page.api.post(`${ROOT}/signoffs`, respond(201, { id: 8 }));
    page.api.get(`${ROOT}/readiness`, signed);
    await page.user.click(sign);
    expect(await screen.findByText("Valid for current source hash")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/signoffs`).at(-1)).toEqual({
      reviewKind: "OWNER",
      note: "Reviewed all balances",
      periodStartDate: "2025-01-01",
      periodEndDate: "2025-12-31",
      retainedEarningsAccountId: 30,
      evidenceHash: "abc123",
    });
    expect(screen.getByRole("textbox", { name: "Review evidence / explanation" })).toHaveValue("");
  });

  it("does not let a capacity sign twice, and revokes with a reason", async () => {
    const page = await openReview({ api: (api) => api.get(`${ROOT}/readiness`, signed) });
    await openSignoffs(page);
    await fill(screen.getByRole("textbox", { name: "Review evidence / explanation" }), "Reviewed all balances");
    expect(screen.getByRole("button", { name: "Sign current source fingerprint" })).toBeDisabled();
    expect(screen.getByText("Revoked or superseded by changed source evidence")).toBeInTheDocument();
    const revoke = screen.getByRole("button", { name: "Revoke signoff" });
    expect(revoke).toBeDisabled();
    await fill(screen.getByRole("textbox", { name: /^Reason to revoke/ }), "A voucher was missed");
    await page.user.click(revoke);
    await waitFor(() =>
      expect(page.sent("POST", `${ROOT}/signoffs/8/revoke`)).toEqual([{ reason: "A voucher was missed" }])
    );
    expect(await screen.findByText("Review revoked with audit reason")).toBeInTheDocument();
  });

  it("never posts a close, even with everything ready and confirmed", async () => {
    const page = await openReview({
      api: (api) => api.get(`${ROOT}/readiness`, { ...signed, reviewedCloseReady: true }),
    });
    await openSignoffs(page);
    await fill(screen.getByRole("textbox", { name: "Optional closing journal note" }), "FY25");
    await fill(screen.getByRole("textbox", { name: "Type CLOSE 2025-12-31 to confirm" }), "CLOSE 2025-12-31");
    expect(screen.getByRole("button", { name: "Reviewed closing locked — pending certification" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Period ends"), { target: { value: "2025-12-30" } });
    expect(await screen.findByRole("textbox", { name: "Type CLOSE 2025-12-31 to confirm" })).toHaveValue("");
    expect(page.writes()).toEqual([]);
  });
});

describe("requiring signatures", () => {
  it.each([
    [false, "Require independent reviewed-close (Owner)", true],
    [true, "Disable mandatory reviewed-close (Owner)", false],
  ])("changes the requirement from %s only with a reason and the typed confirmation", async (now, button, next) => {
    const page = await openReview({
      api: (api) => {
        api.get(`${ROOT}/policy`, {
          ...policy,
          enforceReviewedClose: now,
          updatedAt: "2026-01-02",
          reason: "First setting",
        });
        api.post(`${ROOT}/policy`, respond(403, { message: "Only an owner may change this" }));
      },
    });
    const change = await screen.findByRole("button", { name: button });
    expect(screen.getByText("Last change: 2026-01-02 · First setting")).toBeInTheDocument();
    await fill(screen.getByRole("textbox", { name: "Owner reason for policy change" }), "Auditors asked for it");
    expect(change).toBeDisabled();
    await fill(screen.getByRole("textbox", { name: "Type POLICY CHANGE to confirm" }), "POLICY CHANGE");
    await page.user.click(change);
    expect(await screen.findByText("Only an owner may change this")).toBeInTheDocument();
    page.api.post(`${ROOT}/policy`, { ok: true });
    await page.user.click(change);
    expect(await screen.findByText("Fiscal review requirement updated and audited")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/policy`).at(-1)).toEqual({
      enforce: next,
      reason: "Auditors asked for it",
    });
    expect(screen.getByRole("textbox", { name: "Type POLICY CHANGE to confirm" })).toHaveValue("");
  });
});

describe("the record", () => {
  it("lists and exports reviewed closes and audit events", async () => {
    const downloads = captureDownloads();
    const page = await openReview();
    const exportRows = async (count: number) => {
      await page.user.click(await screen.findByTestId("button-export-fiscal-review"));
      await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
      await waitFor(() => expect(downloads.files).toHaveLength(count), { timeout: 15000 });
    };
    await page.user.click(screen.getByRole("button", { name: "Reviewed closures" }));
    expect(await screen.findByRole("row", { name: /^2025-02-01/ })).toHaveTextContent("Closure #4Voucher #900");
    expect(screen.getByRole("row", { name: /^2024-02-01/ })).toHaveTextContent(
      "Closure #reopenedVoucher #901aminakarimReopened / no longer active"
    );
    await exportRows(1);
    await page.user.click(screen.getByRole("button", { name: "Audit events" }));
    expect(await screen.findByRole("row", { name: /fiscal_review_signoffs/ })).toHaveTextContent("amina—");
    await exportRows(2);
    expect(downloads.names()).toEqual([
      expect.stringMatching(/^reviewed-fiscal-closes.*\.xlsx$/),
      expect.stringMatching(/^fiscal-close-audit-trail.*\.xlsx$/),
    ]);
    downloads.restore();
  }, 30000);
});
