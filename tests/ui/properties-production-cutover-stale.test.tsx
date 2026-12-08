import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PropertiesProductionCutoverPanel } from "@/pages/poimport/PropertiesProductionCutoverPanel";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClient", () => ({ apiRequest: request }));

const transfer = () => screen.getByRole("button", { name: "Transfer all 122 OTW containers" });
const commits = () => request.mock.calls.filter(([method]) => method === "POST");
const view = (client: QueryClient, baselineDigest: string) => {
  const containerIds = Array.from({ length: 122 }, (_, i) => i + 1);
  const request = { baselineDigest };
  return (
    <QueryClientProvider client={client}>
      <PropertiesProductionCutoverPanel
        erpCompanyId={1}
        asOf="2026-12-08"
        ready
        provisioningEvidence="Reviewed"
        otw={{ baselineDigest, containerIds, request, digest: "otw", fullGroup: true, landedTotal: "5638609.13" }}
        parent={{ baselineDigest, containerIds, request, digest: "parent", provisioningDigest: "setup" }}
      />
    </QueryClientProvider>
  );
};

beforeEach(() => request.mockReset());

it("rejects the old review and enables only a freshly reviewed baseline after a clean status read", async () => {
  request.mockImplementation(async (method: string) => {
    if (method === "POST")
      throw Object.assign(new Error("Accounting evidence changed."), {
        status: 409,
        code: "PROPERTIES_CUTOVER_BASELINE_STALE",
      });
    return {
      json: async () => ({
        enabled: true,
        result: null,
        expected: {
          containers: 122,
          landed: "5638609.13",
          suppliers: 21,
          excluded: 2,
          protectedPoReferences: 577,
        },
      }),
    };
  });
  const client = new QueryClient();
  const rendered = render(view(client, "original"));
  await waitFor(() => expect(transfer()).toBeEnabled());
  fireEvent.click(transfer());
  expect(await screen.findByRole("alert")).toHaveTextContent(/capture a fresh review/i);
  expect(transfer()).toBeDisabled();
  expect(commits()).toHaveLength(1);
  rendered.rerender(view(client, "fresh"));
  await waitFor(() => expect(transfer()).toBeEnabled());
  expect(commits()).toHaveLength(1);
});

it("does not unlock an uncertain outcome even after a new review", async () => {
  request.mockImplementation(async (method: string) => {
    if (method === "POST") throw new Error("Network failure");
    return {
      json: async () => ({
        enabled: true,
        result: null,
        expected: {
          containers: 122,
          landed: "5638609.13",
          suppliers: 21,
          excluded: 2,
          protectedPoReferences: 577,
        },
      }),
    };
  });
  const client = new QueryClient();
  const rendered = render(view(client, "original"));
  await waitFor(() => expect(transfer()).toBeEnabled());
  fireEvent.click(transfer());
  expect(await screen.findByRole("alert")).toHaveTextContent(/Do not resubmit/);
  rendered.rerender(view(client, "fresh"));
  expect(transfer()).toBeDisabled();
  expect(commits()).toHaveLength(1);
});
