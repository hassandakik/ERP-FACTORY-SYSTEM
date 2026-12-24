/**
 * The detailed review of a Properties transfer: capture, map suppliers, freeze,
 * preview the journals, the container resale and the parent change, step by step.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { captureDownloads } from "../downloads";
import { fill } from "../pageControls";
import { respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { API, ERP, click, button, openCompany, openReview } from "./cutoverPage";
import { FROZEN, MAPPED, PARENT_PLAN, RESALE, TRANSFER, fullBaseline } from "./cutoverEvidence";

let downloads: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  window.sessionStorage.clear();
  downloads = captureDownloads();
});
afterEach(() => downloads.restore());

async function capture(options: RenderPageOptions = {}) {
  const page = openReview({
    ...options,
    api: (api) => {
      api.get(`${API}/cutover-baseline`, ({ query }) => fullBaseline(query.get("asOf") ?? ""));
      api.post(`${API}/cutover-mapping-preview`, MAPPED);
      api.post(`${API}/phase2-review-freeze`, FROZEN);
      api.post(`${API}/supplier-transfer-preview`, TRANSFER);
      api.post(`${API}/historical-otw-preview`, RESALE);
      api.post(`${API}/parent-cutover-preview`, PARENT_PLAN);
      options.api?.(api);
    },
  });
  await openCompany(page);
  await click(page, "Open detailed/manual review");
  await click(page, "Capture accounting baseline");
  return page;
}
const verifyMapping = (page: RenderedPage) =>
  page.user.click(screen.getAllByRole("button", { name: "Verify mapping and balances" })[0]);
const phase = (id: string) => within(screen.getByTestId(id));

async function reachTransfer(page: RenderedPage) {
  await click(page, "Load review proposals");
  await verifyMapping(page);
  await screen.findByText("Mapping SHA-256: map-1");
  fill(screen.getByLabelText("Documented cutover reason"), "Central purchasing");
  await click(page, "Preview supplier transfer journals");
  return screen.findByTestId("properties-historical-otw-preview");
}

describe("supplier mapping", () => {
  it("shows the captured evidence and sends each reviewed decision", async () => {
    const page = await capture();
    expect(await screen.findByText("SHA-256: base-1")).toBeInTheDocument();
    expect(screen.getByText("Suppliers: 3 · PO records: 1")).toBeInTheDocument();
    expect(screen.getByText("OTW review: 1 · History-only: 1")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "#91: same tax id (conflict)" })).toBeInTheDocument();
    expect(screen.getByText("0 / 3 decisions")).toBeInTheDocument();
    const pick = (name: string, option: string) =>
      page.user.selectOptions(screen.getByLabelText(`Mapping for ${name}`), option);
    // Internal suppliers may only be held.
    const internal = within(screen.getByLabelText("Mapping for Internal")).getAllByRole("option");
    expect(internal.map((option) => option.textContent)).toEqual(["Unreviewed", "Hold"]);
    await pick("Acme", "Merge: P-ACM — Acme P");
    await pick("Internal", "Hold");
    await pick("Beta", "Create supplier");
    expect(screen.getAllByRole("button", { name: "Verify mapping and balances" })[0]).toBeDisabled();
    await pick("Beta", "Unreviewed");
    expect(screen.getByText("2 / 3 decisions")).toBeInTheDocument();
    fill(screen.getByLabelText("Evidence for Acme"), "Same tax number");
    fill(screen.getByLabelText("Evidence for Internal"), "Group company");
    await verifyMapping(page);
    expect(await screen.findByText(/500.00 Cr → 500.00 Cr/)).toBeInTheDocument();
    const [sent] = page.sent("POST", `${API}/cutover-mapping-preview`);
    expect(sent).toEqual({
      erpCompanyId: ERP,
      asOf: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      baselineDigest: "base-1",
      mappings: [
        { sourceSupplierId: 31, action: "merge", targetSupplierId: 91, evidence: "Same tax number" },
        { sourceSupplierId: 32, action: "hold", targetSupplierId: null, evidence: "Group company" },
      ],
    });
    // Changing a decision withdraws the verified preview.
    fill(screen.getByLabelText("Evidence for Acme"), "Other");
    expect(screen.queryByText("Mapping SHA-256: map-1")).toBeNull();
  });

  it("freezes the reviewed proposals with their proofs and holds", async () => {
    const page = await capture();
    await screen.findByText("SHA-256: base-1");
    await click(page, "Download parent, supplier and credit evidence");
    await click(page, "Download baseline JSON");
    await click(page, "Load review proposals");
    await verifyMapping(page);
    await screen.findByText("Mapping SHA-256: map-1");
    await click(page, "Download verified mapping preview");
    expect(button("Freeze and recheck Phase 2 review")).toBeDisabled();
    await page.user.click(screen.getByRole("checkbox", { name: /I reviewed all supplier decisions/ }));
    await click(page, "Freeze and recheck Phase 2 review");
    expect(await screen.findByText(/Frozen review SHA-256: frozen-1/)).toBeInTheDocument();
    const [sent] = page.sent("POST", `${API}/phase2-review-freeze`);
    expect(sent).toMatchObject({
      erpCompanyId: ERP,
      baselineDigest: "base-1",
      mappings: [
        { sourceSupplierId: 31, action: "create", evidence: "Ledger; Similar name; Open balance" },
        { sourceSupplierId: 32, action: "hold", evidence: "Internal" },
        { sourceSupplierId: 33, action: "create", evidence: "Ledger" },
      ],
      parentReviews: [
        { poId: 10, action: "retain-proof", voucherId: 85, receivableAccountId: 401 },
        { poId: 20, action: "hold", voucherId: null, receivableAccountId: null, evidence: "No unique journal" },
      ],
      creditReviews: [
        { companyId: 5, action: "retain-pair", receivableAccountId: 401 },
        { companyId: 6, action: "hold", receivableAccountId: null, evidence: "No link" },
      ],
    });
    await click(page, "Download frozen review manifest");
    expect(await downloads.json(`properties-phase2-frozen-${ERP}.json`)).toEqual(FROZEN);
    expect(downloads.names()).toHaveLength(4);
  });

  it("reports refusals at every step and replies for another baseline", async () => {
    const mapping = [respond(409, { message: "Evidence changed" }), { digest: "x", data: { baselineDigest: "other" } }];
    const page = await capture({
      api: (api) => {
        api.post(`${API}/cutover-mapping-preview`, () => mapping.shift() ?? MAPPED);
        api.post(`${API}/phase2-review-freeze`, { digest: "f", data: { baselineDigest: "base-1" } });
      },
    });
    await screen.findByText("SHA-256: base-1");
    await click(page, "Load review proposals");
    await verifyMapping(page);
    expect(await screen.findByText("Evidence changed")).toBeInTheDocument();
    await verifyMapping(page);
    expect(await screen.findByText("Unexpected preview")).toBeInTheDocument();
    await verifyMapping(page);
    await page.user.click(await screen.findByRole("checkbox", { name: /I reviewed all supplier decisions/ }));
    await click(page, "Freeze and recheck Phase 2 review");
    expect(await screen.findByText("Unexpected frozen review")).toBeInTheDocument();
    fill(screen.getByLabelText("Audit date"), "2026-10-31");
    expect(screen.queryByText("SHA-256: base-1")).toBeNull();
    await click(page, "Return to quick review");
    expect(screen.getByTestId("properties-quick-cutover")).toBeInTheDocument();
  });

  it("refuses a baseline of another date", async () => {
    await capture({ api: (api) => api.get(`${API}/cutover-baseline`, fullBaseline("2020-01-01")) });
    expect(await screen.findByText("Company or audit date changed. Capture again.")).toBeInTheDocument();
  });
});

describe("journals and container resale", () => {
  it("previews the supplier journals, then the full resale with its proofs", async () => {
    const page = await capture();
    await screen.findByText("SHA-256: base-1");
    const panel = within(await reachTransfer(page));
    expect(page.sent("POST", `${API}/supplier-transfer-preview`)).toEqual([
      expect.objectContaining({ erpCompanyId: ERP, baselineDigest: "base-1", reason: "Central purchasing" }),
    ]);
    const transfer = phase("properties-supplier-transfer-preview");
    expect(transfer.getByText("Signed balance to transfer: 500.00 Cr")).toBeInTheDocument();
    expect(
      transfer.getByRole("cell", { name: /Supplier: Dr 500.00 \/ Cr 0.00; Clearing: Dr 0.00/ })
    ).toBeInTheDocument();
    expect(transfer.getByRole("cell", { name: "Balance held" })).toBeInTheDocument();
    // History-only and linked containers never appear as candidates.
    expect(panel.getByText("0 selected / 2 candidates · 2 excluded or held")).toBeInTheDocument();
    await page.user.click(panel.getByRole("button", { name: "Select first 200 OTW candidates" }));
    await page.user.click(panel.getByRole("checkbox", { name: /Require full group/ }));
    fill(panel.getByLabelText(/Common cost evidence/), "Invoice file");
    await page.user.click(panel.getByRole("button", { name: "Apply evidence to selected" }));
    fill(panel.getByLabelText("Cost evidence for ABCU0000002"), "Invoice 200.25");
    fill(panel.getByLabelText(/Explicit review of exact original parent evidence/), "Reviewed proposals");
    fill(panel.getByLabelText("voucherId for ABCU0000002"), "85");
    fill(panel.getByLabelText("receivableAccountId for ABCU0000002"), "401");
    fill(panel.getByLabelText("evidence for ABCU0000002"), "Journal 85 reviewed");
    fill(panel.getByLabelText("localCorrectionVoucherIds for ABCU0000002"), "91");
    fill(panel.getByLabelText("previousContainerNumber for ABCU0000002"), "wxyz1234567");
    fill(panel.getByLabelText("Reviewed mappings JSON"), '[{"sourceStockItemId":7}]');
    fill(panel.getByLabelText("Retained partner supplier decisions"), '[{"sourceSupplierId":32}]');
    await page.user.click(panel.getByRole("checkbox", { name: /Allocate distinct Properties-only references/ }));
    await page.user.click(panel.getByRole("button", { name: "Preview OTW resale" }));
    expect(await panel.findByText("Plan SHA-256: resale-1")).toBeInTheDocument();
    expect(page.sent("POST", `${API}/historical-otw-preview`)).toEqual([
      {
        erpCompanyId: ERP,
        asOf: expect.any(String),
        postingDate: expect.any(String),
        baselineDigest: "base-1",
        reason: "Central purchasing",
        mappings: expect.any(Array),
        containerIds: [1, 2],
        fullGroup: true,
        confirmations: [
          { containerId: 1, cost: "100.50", evidence: "Invoice file" },
          {
            containerId: 2,
            cost: "200.25",
            evidence: "Invoice 200.25",
            parentProof: {
              voucherId: 85,
              receivableAccountId: 401,
              evidence: "Journal 85 reviewed",
              localCorrectionVoucherIds: [91],
              previousContainerNumber: "WXYZ1234567",
            },
          },
        ],
        stockMappings: [{ sourceStockItemId: 7 }],
        retainedPartnerSuppliers: [{ sourceSupplierId: 32 }],
        sourcePoNumberMode: "preserve-original-identities",
        matchedParentEvidenceReview: "Reviewed proposals",
      },
    ]);
    expect(panel.getByText("Total landed cost USD").nextElementSibling).toHaveTextContent("100.50");
    expect(panel.getByText(/Full-group hold: One supplier held/)).toBeInTheDocument();
    expect(
      panel.getByRole("cell", { name: /Periodic voucher #70.*Parent voucher #85.*Evidence candidate #86/ })
    ).toBeInTheDocument();
    expect(panel.getByRole("cell", { name: "Cost evidence differs" })).toBeInTheDocument();
    await page.user.click(panel.getByRole("button", { name: "Download OTW transfer plan" }));
    await click(page, "Download transfer plan");
    expect(downloads.names()).toContain(`historical-otw-preview-${ERP}.json`);
    // A later edit withdraws the reviewed plan.
    await page.user.click(panel.getByRole("button", { name: "Clear selection" }));
    expect(panel.queryByText("Plan SHA-256: resale-1")).toBeNull();
  });

  it.each([
    [{ voucherId: "x" }, /Complete the reviewed parent journal/],
    [
      { voucherId: "85", receivableAccountId: "401", evidence: "Journal 85", localCorrectionVoucherIds: "9,9" },
      /one or two distinct original correction voucher IDs/,
    ],
    [
      { voucherId: "85", receivableAccountId: "401", evidence: "Journal 85", previousContainerNumber: "WXYZ1234567" },
      /requires one original correction voucher ID/,
    ],
    [{ mappings: "{}" }, "Reviewed stock mapping must be a JSON array"],
  ])("refuses an incomplete proof %#", async (fields: Record<string, string>, message) => {
    const page = await capture();
    await screen.findByText("SHA-256: base-1");
    const panel = within(await reachTransfer(page));
    await page.user.click(panel.getByRole("checkbox", { name: "Select ABCU0000002" }));
    fill(panel.getByLabelText("Cost evidence for ABCU0000002"), "Invoice 200.25");
    for (const [key, value] of Object.entries(fields))
      fill(panel.getByLabelText(key === "mappings" ? "Reviewed mappings JSON" : `${key} for ABCU0000002`), value);
    await page.user.click(panel.getByRole("button", { name: "Preview OTW resale" }));
    expect(await panel.findByRole("alert")).toHaveTextContent(message);
    expect(page.sent("POST", `${API}/historical-otw-preview`)).toEqual([]);
  });

  it("refuses a supplier plan or a resale made from other evidence", async () => {
    const page = await capture({
      api: (api) => {
        const plans = [{ ...TRANSFER, data: { ...TRANSFER.data, baselineDigest: "old" } }];
        api.post(`${API}/supplier-transfer-preview`, () => plans.shift() ?? TRANSFER);
        api.post(`${API}/historical-otw-preview`, { ...RESALE, data: { ...RESALE.data, supplierPlanDigest: "old" } });
      },
    });
    await screen.findByText("SHA-256: base-1");
    await click(page, "Load review proposals");
    await verifyMapping(page);
    fill(await screen.findByLabelText("Documented cutover reason"), "Central purchasing");
    await click(page, "Preview supplier transfer journals");
    expect(await screen.findByText(/does not match the reviewed company and evidence/)).toBeInTheDocument();
    await click(page, "Preview supplier transfer journals");
    const panel = within(await screen.findByTestId("properties-historical-otw-preview"));
    await page.user.click(panel.getByRole("checkbox", { name: "Select ABCU0000001" }));
    fill(panel.getByLabelText("Cost evidence for ABCU0000001"), "Invoice 100.50");
    await page.user.click(panel.getByRole("button", { name: "Preview OTW resale" }));
    expect(await panel.findByRole("alert")).toHaveTextContent("Supplier or container plan changed; review again");
  });
});

describe("the parent change", () => {
  it("sends a decision for every child and unlocks nothing by itself", async () => {
    const page = await capture();
    await screen.findByText("SHA-256: base-1");
    const panel = phase("properties-parent-cutover-preview");
    const preview = panel.getByRole("button", { name: "Preview parent cutover" });
    const [kolwezi, partner] = panel.getAllByLabelText("Relationship decision");
    // Only an active dollar ERP company may move.
    expect(within(partner).queryByRole("option", { name: "Move to Properties" })).toBeNull();
    await page.user.selectOptions(kolwezi, "reparent");
    await page.user.selectOptions(partner, "keep");
    const [first, second] = panel.getAllByLabelText("Decision evidence");
    fill(first, "Board approval");
    fill(second, "Separate company");
    expect(preview).toBeDisabled();
    const receivable = panel.getByLabelText("Verified original parent receivable");
    expect(
      within(receivable)
        .getAllByRole("option")
        .map((o) => o.textContent)
    ).toEqual(["Select from original parent", "#401 — Due from Kolwezi (opening 0)"]);
    await page.user.selectOptions(receivable, "401");
    fill(panel.getByLabelText("Credit-pair evidence"), "Reciprocal link");
    await page.user.click(preview);
    expect(await panel.findByText("Plan SHA-256: parent-1")).toBeInTheDocument();
    expect(page.sent("POST", `${API}/parent-cutover-preview`)).toEqual([
      {
        erpCompanyId: ERP,
        asOf: expect.any(String),
        baselineDigest: "base-1",
        childDecisions: [
          { companyId: 5, action: "reparent", evidence: "Board approval" },
          { companyId: 6, action: "keep", evidence: "Separate company" },
        ],
        legacyCredits: [{ companyId: 5, formerParentReceivableAccountId: 401, evidence: "Reciprocal link" }],
      },
    ]);
    expect(panel.getByText(/Planned purchasing companies: Hadi, Kolwezi/)).toBeInTheDocument();
    expect(panel.getByText(/Held: Open voucher/)).toBeInTheDocument();
    await page.user.click(panel.getByRole("button", { name: "Download parent preview" }));
    expect(await downloads.json("properties-parent-cutover-preview.json")).toEqual(PARENT_PLAN);
    const steps = phase("properties-test-cutover");
    expect(steps.queryByText("Complete the parent and dedicated account preview.")).toBeNull();
    expect(steps.getByText("Verify supplier mapping and balances.")).toBeInTheDocument();
    fill(first, "Changed");
    await waitFor(() => expect(panel.queryByText("Plan SHA-256: parent-1")).toBeNull());
    expect(steps.getByText("Complete the parent and dedicated account preview.")).toBeInTheDocument();
  });

  it("refuses a plan for another baseline", async () => {
    const page = await capture({
      api: (api) =>
        api.post(`${API}/parent-cutover-preview`, {
          ...PARENT_PLAN,
          data: { ...PARENT_PLAN.data, baselineDigest: "x" },
        }),
    });
    await screen.findByText("SHA-256: base-1");
    const panel = phase("properties-parent-cutover-preview");
    for (const select of panel.getAllByLabelText("Relationship decision"))
      await page.user.selectOptions(select, "keep");
    for (const input of panel.getAllByLabelText("Decision evidence")) fill(input, "Stays where it is");
    await click(page, "Preview parent cutover");
    expect(await panel.findByRole("alert")).toHaveTextContent("Unexpected or stale cutover preview");
  });
});
