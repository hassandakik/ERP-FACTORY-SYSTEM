import { defined } from "@shared/defined";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { getAppDate } from "@/lib/queryClient";
import { PropertiesQuickCutoverReview } from "@/pages/poimport/PropertiesQuickCutoverReview";
import { installFakeApi, respond } from "./fakeApi";

const API = "/api/intercompany-container-trading";

it("keeps drafted proof and requires fresh review after the preview endpoint rejects a stale digest", async () => {
  const props = { companyId: 10, erpCompanyId: 11 };
  const container = {
    containerId: 42,
    companyId: 12,
    containerNumber: "ABCU1234567",
    cost: "100.00",
    mixedOrMultiplePos: false,
    poIds: [44],
  };
  const proof = {
    voucherId: "85",
    receivableId: "96",
    correctionIds: "",
    previousNumber: "",
    evidence: "Reviewed journal against original",
  };
  const draft = {
    version: 1,
    propertiesCompanyId: 10,
    erpCompanyId: 11,
    reason: "Preserve evidence in the test preview",
    reviewEvidence: "Reviewed original accounting schedule",
    proofs: { "12:42:44:ABCU1234567": proof },
    retained: {},
  };
  const key = "properties-quick-cutover-draft-v1:10:11";
  sessionStorage.setItem(key, JSON.stringify(draft));
  const asOf = getAppDate();
  const makeBaseline = (digest: string) => ({
    digest,
    data: {
      ...props,
      propertiesCompanyId: 10,
      asOf,
      topology: [],
      internalSupplierIds: [],
      creditSettings: [],
      creditBalances: [],
      phase2Review: { supplierReview: [], parentReview: [], creditReview: [] },
      containers: [container],
      summary: { isFormerParent: true, containers: 1, landedTotal: "100.00", historicalPos: 1, issueCount: 0 },
      postingAuthorized: false,
    },
  });
  const api = installFakeApi();
  // The embedded test/production transfer panels read their permanent status;
  // both stay disabled so nothing in this flow can reach a commit.
  api.get(API + "/test-cutover-status", { enabled: false, result: null, message: "Test transfer disabled." });
  api.get(API + "/production-cutover-status", {
    enabled: false,
    result: null,
    expected: { containers: 0, landed: "0.00", suppliers: 0, excluded: 0, protectedPoReferences: 0 },
  });
  const digests = ["a".repeat(64), "b".repeat(64)];
  api.get(API + "/cutover-baseline", () => makeBaseline(defined(digests.shift(), "digests.shift()")));
  api.post(
    API + "/historical-otw-preview",
    respond(409, { message: "Accounting evidence changed.", code: "PROPERTIES_CUTOVER_BASELINE_STALE" })
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PropertiesQuickCutoverReview {...props} />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "1. Capture fresh review" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: /I reviewed the complete original cost/ }));
  fireEvent.click(screen.getByRole("button", { name: "2. Verify all reviews" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Your entered notes and exceptions are still in the draft."
  );
  expect(screen.queryByRole("button", { name: "2. Verify all reviews" })).not.toBeInTheDocument();
  expect(JSON.parse(defined(sessionStorage.getItem(key), "sessionStorage.getItem(key)"))).toEqual(draft);
  fireEvent.click(screen.getByRole("button", { name: "1. Capture fresh review" }));
  expect(await screen.findByDisplayValue("Reviewed original accounting schedule")).toBeInTheDocument();
  expect(screen.getByDisplayValue("85")).toBeInTheDocument();
  expect(screen.getByDisplayValue("96")).toBeInTheDocument();
  expect(screen.getByRole("checkbox", { name: /I reviewed the complete original cost/ })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "2. Verify all reviews" })).toBeDisabled();
  const reviewCalls = () =>
    api.calls.filter(({ path }) => path === API + "/cutover-baseline" || path === API + "/historical-otw-preview");
  await waitFor(() => expect(reviewCalls()).toHaveLength(3));
  expect(reviewCalls().map(({ method, path }) => method + " " + path)).toEqual([
    "GET " + API + "/cutover-baseline",
    "POST " + API + "/historical-otw-preview",
    "GET " + API + "/cutover-baseline",
  ]);
  for (const baselineRead of api.callsTo("GET", API + "/cutover-baseline")) {
    expect(baselineRead.query.get("asOf")).toBe(asOf);
  }
  const preview = api.callsTo("POST", API + "/historical-otw-preview")[0].body as {
    otw: { confirmations: Array<{ parentProof: unknown }> };
  };
  expect(preview.otw.confirmations[0].parentProof).toMatchObject({
    voucherId: 85,
    receivableAccountId: 96,
    evidence: proof.evidence,
  });
  expect(api.calls.some(({ path }) => path.includes("commit"))).toBe(false);
  expect(api.calls.filter(({ method }) => method === "POST")).toHaveLength(1);
});
