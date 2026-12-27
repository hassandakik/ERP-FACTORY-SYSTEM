/** The accounting rollout page: readiness, recording and revoking review evidence, and the owner's release decision. */
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { fill } from "../pageControls";
import UnifiedAccountingRollout from "@/pages/unified-accounting-rollout/UnifiedAccountingRollout";
import type { Policy, Readiness } from "@/pages/unified-accounting-rollout/UnifiedAccountingRolloutTypes";

const ROOT = "/api/accounting/rollout";
const SHA = "a".repeat(40);

const policy = (over: Partial<Policy> = {}): Policy => ({
  companyId: 1,
  releaseMode: "READ_ONLY",
  releaseSha: null,
  updatedBy: null,
  updatedAt: null,
  reason: null,
  configured: false,
  ...over,
});
const review = (id: number, kind: "TECHNICAL" | "SECURITY" | "FINANCE", revoked = false) => ({
  id,
  kind,
  reviewerId: "2",
  reviewerName: `Reviewer ${id}`,
  reviewedAt: "2026-12-01",
  evidenceReference: `run-${id}-evidence`,
  notes: `Checked ${id}`,
  revoked,
});

function readiness(over: Partial<Readiness> = {}): Readiness {
  return {
    companyId: 1,
    businessDate: "2026-12-06",
    deployedSha: SHA,
    releaseMode: "READ_ONLY",
    policy: policy(),
    bookedTrial: { balanced: true, differenceUsd: "0.00", assumedOpeningSides: 0 },
    historicalFx: {
      ready: true,
      unresolvedEntryCount: 0,
      unresolvedVoucherCount: 0,
      sampleVoucherIds: [],
      certified: false,
      caveat: "",
    },
    schema: {
      missing: [],
      unprotected: ["accounting_matches"],
      tables: [{ name: "accounting_matches", exists: true, rls: false, forced: true, hasPolicy: false }],
    },
    posting: {
      perpetualReady: false,
      phase15CanActivateInventory: false,
      phase15CanPostFinancialVouchers: false,
      phase15CanRewriteHistoricalVouchers: false,
    },
    phaseCatalog: [
      { phase: 2, title: "Journals", erpPath: "/vouchers", implementation: "source" },
      { phase: 6, title: "Stock audit", erpPath: "/accounting/stock", implementation: "source" },
      { phase: 7, title: "Production", erpPath: "/accounting/factory-production", implementation: "source" },
      { phase: 8, title: "Statements", erpPath: "/accounting/statements", implementation: "source" },
    ],
    releaseReviews: [],
    reviewsComplete: true,
    blockers: [],
    warnings: ["Openings were assumed"],
    eligibleForExternalReview: true,
    pilotOperational: false,
    metadataEntryReferencesCompatible: true,
    certified: false,
    status: "PROVISIONAL_NOT_CERTIFIED",
    ...over,
  };
}

function open(tab: string, extra?: RenderPageOptions["api"], prefix = "") {
  const route = `${prefix}/accounting/rollout?tab=${tab}`;
  window.history.replaceState(null, "", route);
  return renderPage(<UnifiedAccountingRollout />, {
    route,
    api: (api) => {
      api.get(`${ROOT}/readiness`, readiness());
      api.get(`${ROOT}/policy`, policy());
      extra?.(api);
    },
  });
}

describe("Unified accounting rollout", () => {
  it("shows what passed and which tables are not protected", async () => {
    open("readiness");
    expect(await screen.findByText("Balanced")).toBeInTheDocument();
    expect(screen.getByText(/Structural checks passed/)).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /accounting_matches/ })).toHaveTextContent("accounting_matchesYesNoYesNo");
    expect(screen.getByText("Release mode: Read-only (new financial writers locked)")).toBeInTheDocument();
  });

  it("lists every blocker, and hides figures of another company", async () => {
    const page = open("readiness", (api) =>
      api.get(`${ROOT}/readiness`, readiness({ blockers: ["Trial balance is off"], deployedSha: null }))
    );
    expect(await screen.findByText("• Trial balance is off")).toBeInTheDocument();
    expect(screen.getByText("1 rollout blocker(s). Pilot cannot be approved.")).toBeInTheDocument();
    expect(screen.getByText(/Not available — source signoff cannot be granted/)).toBeInTheDocument();
    page.unmount();
    open("readiness", (api) => api.get(`${ROOT}/readiness`, readiness({ companyId: 2 })));
    await screen.findByRole("button", { name: "Refresh release readiness" });
    expect(screen.queryByText("Balanced")).toBeNull();
  });

  it("records a review against the deployed revision, once there is enough to record", async () => {
    const page = open("reviews", (api) => api.post(`${ROOT}/reviews`, {}));
    const save = await screen.findByRole("button", { name: "Record external evidence review" });
    expect(screen.getByText("No reviews are recorded for the current deployed revision")).toBeInTheDocument();
    fill(screen.getByLabelText("Evidence reference (CI run, audit or PR)"), "run 48213377");
    expect(save).toBeDisabled();
    fill(screen.getByLabelText("What was independently reviewed?"), "Every ledger total");
    await page.user.click(screen.getByRole("combobox", { name: "Review capacity" }));
    await page.user.click(await screen.findByRole("option", { name: "FINANCE" }));
    await page.user.click(save);
    await waitFor(() =>
      expect(page.sent("POST", `${ROOT}/reviews`)).toEqual([
        expect.objectContaining({
          kind: "FINANCE",
          releaseSha: SHA,
          evidenceReference: "run 48213377",
          notes: "Every ledger total",
        }),
      ])
    );
    expect(await screen.findAllByText("External evidence record saved")).not.toHaveLength(0);
    expect(screen.getByLabelText("What was independently reviewed?")).toHaveValue("");
  });

  it("does not record a second current review of the same kind", async () => {
    open("reviews", (api) => api.get(`${ROOT}/readiness`, readiness({ releaseReviews: [review(1, "TECHNICAL")] })));
    fill(await screen.findByLabelText("Evidence reference (CI run, audit or PR)"), "run 48213377");
    fill(screen.getByLabelText("What was independently reviewed?"), "Every ledger total");
    expect(screen.getByRole("button", { name: "Record external evidence review" })).toBeDisabled();
  });

  it("revokes a current review with a reason, and shows a refusal", async () => {
    let refuse = true;
    const page = open("reviews", (api) => {
      api.get(
        `${ROOT}/readiness`,
        readiness({ releaseReviews: [review(4, "TECHNICAL"), review(5, "SECURITY", true)] })
      );
      api.post(`${ROOT}/reviews/:id/revoke`, () =>
        refuse ? respond(403, { message: "Only the Owner may revoke" }) : {}
      );
    });
    const revoke = await screen.findByRole("button", { name: "Owner: revoke review" });
    expect(revoke).toBeDisabled();
    fill(screen.getByLabelText("Owner reason to revoke an existing review"), "The run was for another release");
    await page.user.click(revoke);
    expect(await screen.findAllByText("Only the Owner may revoke")).not.toHaveLength(0);
    refuse = false;
    await page.user.click(revoke);
    await waitFor(() =>
      expect(page.sent("POST", `${ROOT}/reviews/4/revoke`).at(-1)).toEqual(
        expect.objectContaining({ reason: "The run was for another release" })
      )
    );
    expect(await screen.findAllByText(/Release review revoked/)).not.toHaveLength(0);
  });

  it("approves the pilot only with the exact phrase and a reason, for the deployed revision", async () => {
    const page = open("release", (api) => api.post(`${ROOT}/mode`, {}));
    const approve = await screen.findByRole("button", { name: "Owner: approve metadata-only pilot" });
    fill(screen.getByLabelText(/rollout decision and reason/), "Reviews are complete");
    fill(screen.getByLabelText("Type APPROVE PILOT or RETURN READ ONLY"), "approve pilot");
    expect(approve).toBeDisabled();
    fill(screen.getByLabelText("Type APPROVE PILOT or RETURN READ ONLY"), "APPROVE PILOT");
    await page.user.click(approve);
    await waitFor(() =>
      expect(page.sent("POST", `${ROOT}/mode`)).toEqual([
        expect.objectContaining({ mode: "METADATA_PILOT", releaseSha: SHA, reason: "Reviews are complete" }),
      ])
    );
  });

  it("returns a pilot company to read-only without naming a revision", async () => {
    const page = open("release", (api) => {
      api.get(`${ROOT}/policy`, policy({ releaseMode: "METADATA_PILOT", releaseSha: SHA, configured: true }));
      api.post(`${ROOT}/mode`, {});
    });
    expect(await screen.findByText("Release mode: Metadata pilot configured — writers locked")).toBeInTheDocument();
    fill(screen.getByLabelText(/rollout decision and reason/), "Pilot is finished");
    fill(screen.getByLabelText("Type APPROVE PILOT or RETURN READ ONLY"), "RETURN READ ONLY");
    await page.user.click(screen.getByRole("button", { name: "Owner: return to read-only" }));
    await waitFor(() =>
      expect(page.sent("POST", `${ROOT}/mode`)).toEqual([
        expect.objectContaining({ mode: "READ_ONLY", releaseSha: null, reason: "Pilot is finished" }),
      ])
    );
  });

  it("offers Retry when the policy or the readiness cannot be read", async () => {
    let failing = true;
    const page = open("release", (api) =>
      api.get(`${ROOT}/policy`, () => (failing ? respond(500, { message: "Policy store offline" }) : policy()))
    );
    expect(await screen.findByText("Policy store offline")).toBeInTheDocument();
    failing = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Owner-governed company rollout")).toBeInTheDocument();
    page.unmount();
    open("readiness", (api) => api.get(`${ROOT}/readiness`, respond(503, { message: "Readiness offline" })));
    expect(await screen.findByText("Readiness offline")).toBeInTheDocument();
  });

  it.each([
    ["", ["/vouchers", "/accounting/stock", "/accounting/factory-production", "/accounting/statements"]],
    ["/factory", ["/factory/vouchers", null, "/factory/accounting/production", "/factory/accounting/statements"]],
    ["/properties", ["/properties/vouchers", null, null, "/properties/accounting/statements"]],
  ])("opens each phase's own page from %s/accounting/rollout", async (prefix, pages) => {
    const page = open("phases", undefined, prefix);
    for (const [index, title] of ["Journals", "Stock audit", "Production", "Statements"].entries()) {
      const phase = (await screen.findByText(new RegExp(`· ${title}`))).parentElement;
      if (!phase) throw new Error(`no row for ${title}`);
      const target = pages[index];
      if (target === null) {
        expect(within(phase).getByText("Available in ERP accounting")).toBeInTheDocument();
        continue;
      }
      await page.user.click(within(phase).getByRole("button", { name: "Open page" }));
      await waitFor(() => expect(page.path()).toBe(target));
    }
  });
});
