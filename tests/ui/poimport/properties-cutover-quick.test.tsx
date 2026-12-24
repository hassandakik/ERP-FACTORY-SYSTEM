/**
 * Moving existing on-the-way containers under Properties: the one-baseline
 * quick review and the test transfer it unlocks.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { captureDownloads } from "../downloads";
import { fill } from "../pageControls";
import { respond, type RenderedPage } from "../pageHarness";
import {
  API,
  COMMITTED,
  ERP,
  VERIFIED,
  baseline,
  button,
  candidate,
  click,
  openCompany,
  openReview,
} from "./cutoverPage";

let downloads: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  window.sessionStorage.clear();
  downloads = captureDownloads();
});
afterEach(() => downloads.restore());

async function capture(page: RenderedPage) {
  await openCompany(page);
  await click(page, "1. Capture fresh review");
  await screen.findByText("Exceptions only");
}
const attestation = () => screen.getByRole("checkbox", { name: /I reviewed the complete original cost/ });
async function verify(page: RenderedPage) {
  fill(screen.getByLabelText(/Original cost and accounting review reference/), " Invoice file 2026-11 ");
  await page.user.click(attestation());
  await click(page, "2. Verify all reviews");
}

describe("the quick review", () => {
  it("sends the whole reviewed group and then allows one test transfer", async () => {
    let status: unknown = { enabled: true, database: "erp_test", result: null };
    const page = openReview({
      api: (api) => {
        api.get(`${API}/test-cutover-status`, () => status);
        api.post(`${API}/test-cutover-commit`, () => {
          status = { enabled: true, database: "erp_test", result: COMMITTED };
          return { ...COMMITTED, committed: true, productionActivationAuthorized: false };
        });
      },
    });
    await capture(page);
    expect(screen.getByText("Authorized test database: erp_test")).toBeInTheDocument();
    expect(screen.getByText("Remaining steps before permanent transfer")).toBeInTheDocument();
    // Container 2 has no unique parent journal, so it asks for the proof.
    fill(screen.getByLabelText("Parent voucher ID"), "85");
    fill(screen.getByLabelText("Parent receivable account ID"), "401");
    fill(screen.getByLabelText(/Existing correction voucher ID/), "91");
    fill(screen.getByLabelText(/Previous container number/), "wxyz1234567");
    fill(screen.getByLabelText(/Reviewed journal\/renumbering evidence/), "Journal 85 reviewed");
    await verify(page);
    expect(await screen.findByText("All non-provisioning review checks passed.")).toBeInTheDocument();
    const evidence = "Invoice file 2026-11";
    const [sent] = page.sent("POST", `${API}/historical-otw-preview`) as Array<Record<string, unknown>>;
    expect(sent).toMatchObject({
      erpCompanyId: ERP,
      reviewEvidence: evidence,
      otw: {
        baselineDigest: "base-1",
        postingDate: sent.asOf,
        containerIds: [1, 2, 3],
        fullGroup: true,
        confirmations: [
          { containerId: 1, cost: "100.50", evidence },
          {
            containerId: 2,
            cost: "200.25",
            evidence,
            parentProof: {
              voucherId: 85,
              receivableAccountId: 401,
              evidence: "Journal 85 reviewed",
              localCorrectionVoucherIds: [91],
              previousContainerNumber: "WXYZ1234567",
            },
          },
          { containerId: 3, cost: "10", evidence },
        ],
        mappings: [
          { sourceSupplierId: 31, action: "create", targetSupplierId: null, evidence: "Ledger evidence" },
          {
            sourceSupplierId: 32,
            action: "hold",
            targetSupplierId: null,
            evidence: "Ledger evidence; Partner company",
          },
        ],
        retainedPartnerSuppliers: [
          {
            sourceSupplierId: 32,
            partnerCompanyId: 6,
            evidence: "Operator reviewed and approved separate settled partner history: Settled Partner / Partner Co",
          },
        ],
        stockMappings: [],
      },
      parent: {
        baselineDigest: "base-1",
        childDecisions: [
          { companyId: 5, action: "reparent" },
          { companyId: 6, action: "keep" },
        ],
        legacyCredits: [{ companyId: 5, formerParentReceivableAccountId: 401 }],
      },
    });
    const form = screen.getByTestId("properties-test-cutover");
    expect(form).toHaveTextContent("Reviewed test scope: 3 OTW containers at USD 310.75. Zero markup.");
    const commit = button("Permanently transfer OTW on test database");
    fill(screen.getByLabelText(/Verified test backup/), " snapshot 2026-12-01 ");
    await page.user.click(screen.getByRole("checkbox", { name: /I verified this is the isolated test database/ }));
    fill(screen.getByLabelText(/^Type TRANSFER OTW/), "transfer otw on test database");
    expect(commit).toBeDisabled();
    fill(screen.getByLabelText(/^Type TRANSFER OTW/), "TRANSFER OTW ON TEST DATABASE");
    await page.user.click(commit);
    expect(await screen.findByText("Committed to the test database — event #900")).toBeInTheDocument();
    const commits = page.sent("POST", `${API}/test-cutover-commit`);
    expect(commits).toEqual([
      {
        erpCompanyId: ERP,
        asOf: sent.asOf,
        parent: sent.parent,
        otw: sent.otw,
        expectedOriginalParentDigest: "parent-1",
        expectedOriginalOtwDigest: "otw-1",
        expectedProvisioningDigest: "setup-1",
        provisioningEvidence: expect.stringContaining("dedicated zero-opening"),
        expectedContainerCount: 3,
        expectedLandedTotal: "310.75",
        confirmation: "TRANSFER OTW ON TEST DATABASE",
        backupReference: "snapshot 2026-12-01",
      },
    ]);
    await click(page, "Download committed result");
    expect(await downloads.json("properties-test-cutover-result-900.json")).toMatchObject({ id: 900 });
  });

  it("keeps the transfer locked while anything is held", async () => {
    const page = openReview({
      api: (api) =>
        api.post(`${API}/historical-otw-preview`, {
          ...VERIFIED,
          heldContainers: [{ containerId: 3, containerNumber: null, reasons: ["Cost differs", "No GIT journal"] }],
          groupHolds: ["Group difference 1.00"],
          parentHolds: ["Kolwezi credit unresolved"],
          heldSupplierIds: [31],
        }),
    });
    await capture(page);
    await verify(page);
    expect(await screen.findByText("Review holds require attention.")).toBeInTheDocument();
    for (const text of ["3: Cost differs; No GIT journal", "Group difference 1.00", "Kolwezi credit unresolved"])
      expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByText("Held supplier IDs: 31")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Permanently transfer/ })).toBeNull();
    // The held container now asks for its proof too; clearing it removes the card's inputs.
    expect(screen.getAllByLabelText("Parent voucher ID")).toHaveLength(2);
    await click(page, "Download review summary");
    expect(await downloads.json("properties-quick-review-plan.json")).toMatchObject({ otwDigest: "otw-1" });
  });

  it.each([
    ["voucherId", "Parent voucher ID", "x", "Enter a valid parent voucher ID"],
    ["corrections", /Existing correction voucher ID/, "9, 9", "Use one or two distinct correction IDs for ABCU0000002"],
    [
      "previous",
      /Previous container number/,
      "WXYZ1234567",
      /Previous container number requires one correction journal/,
    ],
    ["evidence", "Parent receivable account ID", "401", "Review evidence required for ABCU0000002"],
  ])("refuses an incomplete %s proof before asking the server", async (kind, label, value, message) => {
    const page = openReview();
    await capture(page);
    if (kind === "voucherId") fill(screen.getByLabelText(/Reviewed journal\/renumbering/), "Reviewed journal");
    fill(screen.getByLabelText(label), value);
    await verify(page);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(page.sent("POST", `${API}/historical-otw-preview`)).toEqual([]);
  });

  it("adds and clears a manual exception and asks for approval again after an edit", async () => {
    const page = openReview();
    await capture(page);
    await page.user.click(attestation());
    await page.user.selectOptions(
      screen.getByLabelText("Add another parent-journal exception"),
      "ABCU0000003 — Kolwezi"
    );
    expect(screen.getAllByLabelText("Parent voucher ID")).toHaveLength(2);
    fill(screen.getAllByLabelText("Parent voucher ID")[1], "12");
    expect(attestation()).not.toBeChecked();
    await page.user.click(screen.getAllByRole("button", { name: "Clear exception" })[1]);
    expect(screen.getAllByLabelText("Parent voucher ID")).toHaveLength(1);
    // Not keeping the settled partner separate leaves an unresolved supplier.
    await page.user.click(screen.getByRole("checkbox", { name: /Keep Settled Partner/ }));
    expect(screen.getByText(/Supplier decisions need detailed review: Settled Partner #32/)).toBeInTheDocument();
    expect(button("2. Verify all reviews")).toBeDisabled();
  });

  it.each([
    ["another company", { erpCompanyId: 5 }, "Unexpected company or audit baseline"],
    ["a child company", { summary: { isFormerParent: false } }, "Choose the current global parent company"],
  ])("refuses a baseline for %s", async (_name, fields, message) => {
    const page = openReview({
      api: (api) => api.get(`${API}/cutover-baseline`, ({ query }) => baseline(query.get("asOf") ?? "", fields)),
    });
    const review = await openCompany(page);
    await click(page, "1. Capture fresh review");
    expect(await within(review).findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText("Exceptions only")).toBeNull();
  });

  it.each([
    [{ containers: [candidate(1, ERP, null)] }, /missing, mixed or unsupported original PO costs/],
    [{ creditSettings: [{ companyId: 5, parentCreditAccountId: 777 }] }, /Unresolved former credit pair for Kolwezi/],
  ])("does not verify unsupported evidence %#", async (fields, message) => {
    const page = openReview({
      api: (api) => api.get(`${API}/cutover-baseline`, ({ query }) => baseline(query.get("asOf") ?? "", fields)),
    });
    await capture(page);
    await verify(page);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(page.sent("POST", `${API}/historical-otw-preview`)).toEqual([]);
  });

  it("explains a refused or mismatching verification", async () => {
    const replies = [
      respond(409, { message: "Totals differ", code: "GROUP_MISMATCH" }),
      { ...VERIFIED, containerIds: [1, 2] },
    ];
    const page = openReview({ api: (api) => api.post(`${API}/historical-otw-preview`, () => replies.shift()) });
    await capture(page);
    await verify(page);
    expect(await screen.findByText("GROUP_MISMATCH: Totals differ")).toBeInTheDocument();
    await click(page, "2. Verify all reviews");
    expect(await screen.findByText("Review scope changed; capture again")).toBeInTheDocument();
  });
});

describe("draft files", () => {
  const upload = (page: RenderedPage, value: unknown) =>
    page.user.upload(
      screen.getByLabelText("Load saved cutover draft"),
      new File([JSON.stringify(value)], "draft.json", { type: "application/json" })
    );
  it("saves, clears and restores the notes", async () => {
    const page = openReview();
    await capture(page);
    const notes = () => screen.getByLabelText(/Original cost and accounting review reference/);
    fill(notes(), "Invoice file 2026-11");
    fill(screen.getByLabelText("Cutover reason"), "Central purchasing");
    await click(page, "Save draft file");
    const saved = await downloads.json("properties-review-draft.json");
    expect(saved).toMatchObject({ reason: "Central purchasing", reviewEvidence: "Invoice file 2026-11" });
    await click(page, "Clear draft");
    expect(notes()).toHaveValue("");
    await upload(page, saved);
    await waitFor(() => expect(notes()).toHaveValue("Invoice file 2026-11"));
    fill(screen.getByLabelText("Audit date"), "2026-11-30");
    expect(screen.queryByText("Exceptions only")).toBeNull();
    await upload(page, { version: 1, propertiesCompanyId: 1, erpCompanyId: 99 });
    expect(await screen.findByText("Saved draft belongs to a different company pair")).toBeInTheDocument();
  });
});
