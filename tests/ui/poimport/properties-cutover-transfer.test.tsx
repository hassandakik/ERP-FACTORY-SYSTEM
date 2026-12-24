/** Permanent transfers of a reviewed Properties group: production, and the test credit handover. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { captureDownloads } from "../downloads";
import { fill } from "../pageControls";
import { respond, type RenderPageOptions } from "../pageHarness";
import { API, COMMITTED, ERP, click, button, openCompany, openReview } from "./cutoverPage";

let downloads: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  window.sessionStorage.clear();
  downloads = captureDownloads();
});
afterEach(() => downloads.restore());

const EXPECTED = { containers: 3, landed: "310.75", suppliers: 1, excluded: 1, protectedPoReferences: 12 };
const production = (fields: Record<string, unknown> = {}) => ({
  enabled: true,
  result: null,
  expected: EXPECTED,
  ...fields,
});
const receipt = {
  id: 55,
  payload: { committed: true, groupNetPosition: { before: { netPosition: 10 }, after: { netPosition: 10 } } },
};

async function reviewed(options: RenderPageOptions = {}) {
  const page = openReview(options);
  await openCompany(page);
  await click(page, "1. Capture fresh review");
  await screen.findByText("Exceptions only");
  fill(screen.getByLabelText(/Original cost and accounting review reference/), "Invoice file 2026-11");
  await page.user.click(screen.getByRole("checkbox", { name: /I reviewed the complete original cost/ }));
  await click(page, "2. Verify all reviews");
  await screen.findByText("All non-provisioning review checks passed.");
  return { page, panel: within(screen.getByTestId("properties-production-cutover")) };
}

describe("the production transfer", () => {
  it("posts the reviewed group once and shows the receipt", async () => {
    let status = production();
    const { page, panel } = await reviewed({
      api: (api) => {
        api.get(`${API}/production-cutover-status`, () => status);
        api.post(`${API}/production-cutover-review-export`, { exported: true });
        api.post(`${API}/production-cutover-commit`, () => {
          status = production({ result: receipt });
          return { ...receipt, committed: true };
        });
      },
    });
    await click(page, "Download exact production review request");
    await waitFor(() => expect(downloads.names()).toEqual(["properties-production-otw-review.json"]));
    expect(await downloads.json("properties-production-otw-review.json")).toEqual({ exported: true });
    await click(page, /Transfer all 122 OTW containers/);
    expect(await panel.findByText(/committed, receipt #55. Group Net Position: 10/)).toBeInTheDocument();
    const [review] = page.sent("POST", `${API}/historical-otw-preview`) as Array<Record<string, unknown>>;
    const body = {
      erpCompanyId: ERP,
      asOf: review.asOf,
      parent: review.parent,
      otw: review.otw,
      expectedOriginalParentDigest: "parent-1",
      expectedOriginalOtwDigest: "otw-1",
      expectedProvisioningDigest: "setup-1",
      provisioningEvidence: expect.stringContaining("dedicated zero-opening"),
    };
    expect(page.sent("POST", `${API}/production-cutover-commit`)).toEqual([body]);
    expect(page.sent("POST", `${API}/production-cutover-review-export`)).toEqual([body]);
    expect(panel.queryByRole("button", { name: /Transfer all/ })).toBeNull();
  });

  it("refuses a review that is not the approved production scope", async () => {
    const { panel } = await reviewed({
      api: (api) =>
        api.get(`${API}/production-cutover-status`, production({ expected: { ...EXPECTED, landed: "999.00" } })),
    });
    expect(panel.getByRole("alert")).toHaveTextContent("This review does not match the production scope.");
    expect(button(/Transfer all 122 OTW containers/)).toBeDisabled();
  });

  it("never offers a second attempt after an unclear answer", async () => {
    const { page, panel } = await reviewed({
      api: (api) => {
        api.get(`${API}/production-cutover-status`, production());
        api.post(`${API}/production-cutover-commit`, { ...receipt, committed: false });
        api.post(`${API}/production-cutover-review-export`, respond(500, { message: "Export failed" }));
      },
    });
    await click(page, "Download exact production review request");
    expect(await panel.findByText("Export failed")).toBeInTheDocument();
    await click(page, /Transfer all 122 OTW containers/);
    expect(await panel.findByText(/Commit not confirmed.*Do not resubmit from this screen/)).toBeInTheDocument();
    await click(page, "Check permanent production status");
    await waitFor(() => expect(button("Check permanent production status")).toBeEnabled());
    expect(button(/Transfer all 122 OTW containers/)).toBeDisabled();
    expect(page.sent("POST", `${API}/production-cutover-commit`)).toHaveLength(1);
  });
});

describe("a refused test transfer", () => {
  it("asks for the status before another attempt", async () => {
    const { page } = await reviewed({
      api: (api) => api.post(`${API}/test-cutover-commit`, respond(409, { message: "Reconciliation mismatch." })),
    });
    fill(screen.getByLabelText(/Verified test backup/), "snapshot 2026-12-01");
    await page.user.click(screen.getByRole("checkbox", { name: /I verified this is the isolated test database/ }));
    fill(screen.getByLabelText(/^Type TRANSFER OTW/), "TRANSFER OTW ON TEST DATABASE");
    const commit = button("Permanently transfer OTW on test database");
    await page.user.click(commit);
    expect(
      await screen.findByText(/Reconciliation mismatch. Check status before attempting again/)
    ).toBeInTheDocument();
    expect(commit).toBeDisabled();
    await click(page, "Check test transfer status");
    await waitFor(() => expect(commit).toBeEnabled());
  });
});

describe("the credit handover after a test transfer", () => {
  const preview = (held = false) => ({
    digest: "handover-1",
    data: {
      asOf: "2026-12-01",
      plan: {
        held,
        signedTransferTotal: "300.00",
        rows: [{ companyId: 5, carryBalance: "300.00", heldReasons: held ? ["Balance moved"] : [] }],
      },
      mappings: [
        {
          companyId: 5,
          name: "Kolwezi",
          originalChildAccountId: 501,
          propertiesReceivableId: 601,
          formerReceivableId: 401,
        },
        {
          companyId: 7,
          name: "Unplanned",
          originalChildAccountId: 1,
          propertiesReceivableId: 2,
          formerReceivableId: 3,
        },
      ],
    },
  });
  async function handover(reply: () => unknown, commit?: () => unknown) {
    const page = openReview({
      api: (api) => {
        api.get(`${API}/test-cutover-status`, ({ query }) =>
          query.get("creditHandover") ? reply() : { enabled: true, database: "erp_test", result: COMMITTED }
        );
        if (commit) api.post(`${API}/test-cutover-commit`, commit);
      },
    });
    await openCompany(page);
    await page.user.click(await screen.findByRole("button", { name: "Preview / check credit handover" }));
    return page;
  }
  const REVIEWED = /I reviewed the exact balances and authorize/;

  it("carries the reviewed balances with the typed approval", async () => {
    let done = false;
    const result = { id: 12, payload: { signedTransferTotal: "300.00", rows: [{}] } };
    const page = await handover(
      () => (done ? { committed: true, result } : { committed: false, preview: preview() }),
      () => {
        done = true;
        return { committed: true, result };
      }
    );
    expect(
      await screen.findByText(/Kolwezi: retain child #501, former parent #401 → Properties #601/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Unplanned/)).toBeNull();
    const apply = button("Apply credit account handover");
    fill(screen.getByLabelText("Verified recoverable test backup"), "snapshot 2026-12-01");
    fill(screen.getByLabelText(/^Type REUSE ORIGINAL/), "REUSE ORIGINAL CREDIT ACCOUNTS ON TEST");
    expect(apply).toBeDisabled();
    await page.user.click(screen.getByRole("checkbox", { name: REVIEWED }));
    await page.user.click(apply);
    expect(await screen.findByText(/Committed credit handover #12: USD 300.00; 1 original child/)).toBeInTheDocument();
    expect(page.sent("POST", `${API}/test-cutover-commit`)).toEqual([
      {
        mode: "credit-handover",
        erpCompanyId: ERP,
        asOf: "2026-12-01",
        expectedDigest: "handover-1",
        confirmation: "REUSE ORIGINAL CREDIT ACCOUNTS ON TEST",
        backupReference: "snapshot 2026-12-01",
      },
    ]);
  });

  it("cannot be approved while a balance is held", async () => {
    await handover(() => ({ committed: false, preview: preview(true) }));
    expect(await screen.findByText(/USD 300.00 — Balance moved/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: REVIEWED })).toBeDisabled();
    expect(button("Apply credit account handover")).toBeDisabled();
  });

  it("shows a failed read and a refused handover", async () => {
    let reads = 0;
    const page = await handover(
      () => (reads++ ? { committed: false, preview: preview() } : respond(503, { message: "Database busy" })),
      () => respond(409, { message: "Balances changed" })
    );
    expect(await screen.findByText("Database busy")).toBeInTheDocument();
    await click(page, "Preview / check credit handover");
    await page.user.click(await screen.findByRole("checkbox", { name: REVIEWED }));
    fill(screen.getByLabelText("Verified recoverable test backup"), "snapshot 2026-12-01");
    fill(screen.getByLabelText(/^Type REUSE ORIGINAL/), "REUSE ORIGINAL CREDIT ACCOUNTS ON TEST");
    await click(page, "Apply credit account handover");
    expect(await screen.findByText("Balances changed. Check status before any retry.")).toBeInTheDocument();
    expect(button("Apply credit account handover")).toBeDisabled();
  });
});
