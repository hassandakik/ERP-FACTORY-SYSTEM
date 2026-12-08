import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PropertiesQuickCutoverReview } from "@/pages/poimport/PropertiesQuickCutoverReview";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClient", () => ({ apiRequest: request, getAppDate: () => "2026-12-08" }));
vi.mock("@/pages/poimport/PropertiesTestCutoverPanel", () => ({
  PropertiesTestCutoverPanel: () => null,
  reviewedTestLandedTotal: () => "100.00",
}));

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
  const makeBaseline = (digest: string) => ({
    json: async () => ({
      digest,
      data: {
        ...props,
        propertiesCompanyId: 10,
        asOf: "2026-12-08",
        topology: [],
        internalSupplierIds: [],
        creditSettings: [],
        creditBalances: [],
        phase2Review: { supplierReview: [], parentReview: [], creditReview: [] },
        containers: [container],
        summary: { isFormerParent: true, containers: 1, landedTotal: "100.00", historicalPos: 1, issueCount: 0 },
        postingAuthorized: false,
      },
    }),
  });
  request
    .mockResolvedValueOnce(makeBaseline("a".repeat(64)))
    .mockRejectedValueOnce(
      Object.assign(new Error("Accounting evidence changed."), {
        status: 409,
        code: "PROPERTIES_CUTOVER_BASELINE_STALE",
      })
    )
    .mockResolvedValueOnce(makeBaseline("b".repeat(64)));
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
  expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual(draft);
  fireEvent.click(screen.getByRole("button", { name: "1. Capture fresh review" }));
  expect(await screen.findByDisplayValue("Reviewed original accounting schedule")).toBeInTheDocument();
  expect(screen.getByDisplayValue("85")).toBeInTheDocument();
  expect(screen.getByDisplayValue("96")).toBeInTheDocument();
  expect(screen.getByRole("checkbox", { name: /I reviewed the complete original cost/ })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "2. Verify all reviews" })).toBeDisabled();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(request.mock.calls[1][0]).toBe("POST");
  expect(request.mock.calls[1][1]).toMatch(/\/historical-otw-preview$/);
  expect(request.mock.calls[1][2].otw.confirmations[0].parentProof).toMatchObject({
    voucherId: 85,
    receivableAccountId: 96,
    evidence: proof.evidence,
  });
  expect(request.mock.calls.some(([, url]) => String(url).includes("test-cutover-commit"))).toBe(false);
});
