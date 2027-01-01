import * as submit from "@/components/offloadDialogSubmit";
import * as forms from "@/components/useOffloadDialogFormState";
import * as requests from "@/lib/queryClient";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { useOffloadDialogModel } from "@/components/OffloadDialogModel";
import { offloadChargeSummary } from "@/components/offloadChargeSummary";
import { useForm, type UseFormReturn } from "react-hook-form";
import type { LinkedContainerTrade } from "@/pages/containers/types";

const calls = {
  erp: vi.spyOn(submit, "submitErpOffload").mockResolvedValue({}),
  sp: vi.spyOn(submit, "submitSpOffload").mockResolvedValue({}),
  linked: vi.spyOn(submit, "submitLinkedOffloadReceipt").mockResolvedValue({}),
  allowed: true,
  partner: false,
};
vi.spyOn(submit, "invalidateOffloadQueries").mockImplementation(() => undefined);
vi.spyOn(requests, "apiRequest").mockImplementation(async () =>
  Response.json({
    tradeId: 4,
    destinationCompanyId: 8,
    inventoryAccountStatus: "ready",
    inventoryAccountId: 101,
    locations: [{ id: 6, name: "Main" }],
  })
);
type OffloadForm = ReturnType<typeof forms.useOffloadDialogFormState>["form"];
type OffloadValues = OffloadForm extends UseFormReturn<infer Values> ? Values : never;
const emptyForm: Partial<OffloadValues> = {
  correctionAction: "replace",
  localChargeEvidence: "",
  confirmedLocalChargeCorrection: false,
};
vi.spyOn(forms, "useOffloadDialogFormState").mockImplementation(() => ({
  form: useForm<OffloadValues>({ defaultValues: emptyForm }),
  recordChanges: { allowed: calls.allowed, isCreateOnly: false, canCreate: () => calls.allowed, reason: "Read only" },
  setLocation: vi.fn(),
  toast: vi.fn(),
  isSpCompany: calls.partner,
  locationId: 6,
  setLocationId: vi.fn(),
  offloadDate: "2026-12-16",
  duties: "10",
  setDuties: vi.fn(),
  setDutiesAccountId: vi.fn(),
  transportFees: "20",
  setTransportFees: vi.fn(),
  setTransportAccountId: vi.fn(),
  additionalCharges: [],
  setAdditionalCharges: vi.fn(),
  ledgerAccounts: [],
  spDutiesAmount: "15",
  spTransportAmount: "5",
  setOffloadDate: vi.fn(),
  dutiesAccountId: "",
  transportAccountId: "",
  setSpDutiesAmount: vi.fn(),
  spDutiesMethod: "prepaid_expenses",
  setSpDutiesMethod: vi.fn(),
  spDutiesAgentId: "",
  setSpDutiesAgentId: vi.fn(),
  setSpTransportAmount: vi.fn(),
  spTransportMethod: "prepaid_expenses",
  setSpTransportMethod: vi.fn(),
  spTransportAgentId: "",
  setSpTransportAgentId: vi.fn(),
  locations: [],
  parentAgents: [],
  spStatusData: undefined,
  containerData: undefined,
}));
const trade: LinkedContainerTrade = {
  id: 4,
  version: 3,
  sourceCompanyId: 1,
  destinationCompanyId: 8,
  destinationPoId: 9,
  destinationView: true,
  originKind: "historical-po",
  correctionAvailable: true,
  received: {
    id: 22,
    postingDate: "2026-12-15",
    locationId: 6,
    localCharges: [{ kind: "duties", amount: "10", description: "Duty", creditAccountId: 42 }],
  },
};
function show(linkedTrade?: LinkedContainerTrade) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(
    () =>
      useOffloadDialogModel({
        open: true,
        onOpenChange: vi.fn(),
        containerId: 2,
        containerNumber: "ABC",
        totalBales: 10,
        linkedTrade,
      }),
    { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }
  ).result;
}
beforeEach(() => {
  vi.clearAllMocks();
  calls.allowed = true;
  calls.partner = false;
});
it("allocates ERP or partner charges once and respects zero and nonzero linked totals", () => {
  const data = {
    containerData: { charges: [{ amount: "100" }, { amount: -2 }], container: { chargesTotal: "25" } },
    duties: "10",
    transportFees: "20",
    additionalCharges: [{ amount: "5" }],
    spDutiesAmount: "2",
    spTransportAmount: "3",
    isSpCompany: false,
  };
  expect(offloadChargeSummary(data, false, 10)).toEqual({
    poChargesTotal: 100,
    manualCharges: 35,
    totalCharges: 135,
    additionalCostPerBale: 13.5,
  });
  expect(offloadChargeSummary({ ...data, isSpCompany: true }, true, 10).additionalCostPerBale).toBe(3);
  data.containerData.container.chargesTotal = "0";
  expect(offloadChargeSummary(data, true, 0)).toMatchObject({ totalCharges: 35, additionalCostPerBale: 0 });
});
it.each([true, false])("routes ordinary submissions by partner status %s", async (partner) => {
  calls.partner = partner;
  const model = show();
  await act(async () => {
    await model.current.offloadMutation.mutateAsync();
  });
  expect(partner ? calls.sp : calls.erp).toHaveBeenCalledWith(
    expect.objectContaining({
      locationId: 6,
      containerId: 2,
      ...(partner ? { spDutiesAmount: "15" } : { duties: "10" }),
    })
  );
  expect(partner ? calls.erp : calls.sp).not.toHaveBeenCalled();
  expect(calls.linked).not.toHaveBeenCalled();
});
it.each(["replace", "reverse"] as const)("requires correction evidence before %s", async (action) => {
  const model = show(trade);
  await waitFor(() => expect(model.current.receivingOptions.isSuccess).toBe(true));
  expect(model.current.form.getValues()).toMatchObject({ duties: "10", locationId: 6 });
  expect(model.current.canSubmitLinkedReceipt).toBe(false);
  act(() => {
    model.current.setCorrectionAction(action);
    model.current.setLocalChargeEvidence("Reviewed receipt");
  });
  expect(model.current.canSubmitLinkedReceipt).toBe(false);
  act(() => model.current.setConfirmedLocalChargeCorrection(true));
  expect(model.current.canSubmitLinkedReceipt).toBe(true);
  await act(async () => {
    await model.current.offloadMutation.mutateAsync();
  });
  expect(calls.linked).toHaveBeenCalledWith(
    expect.objectContaining({
      receiptId: 22,
      inventoryAccountId: 101,
      correcting: true,
      correctionAction: action,
      canSubmitLinkedReceipt: true,
    })
  );
  expect(calls.erp).not.toHaveBeenCalled();
  expect(calls.sp).not.toHaveBeenCalled();
});
it("refuses correction of a suspended receipt", () => {
  const model = show({ ...trade, received: { id: 22, locationId: 6, postingDate: "2026-12-15", suspended: true } });
  expect(model.current.correcting).toBe(false);
  expect(model.current.canSubmitLinkedReceipt).toBe(false);
});
it("blocks read-only writes at submission", async () => {
  calls.allowed = false;
  const model = show();
  await act(async () => {
    await expect(model.current.offloadMutation.mutateAsync()).rejects.toThrow("Read only");
  });
  expect(calls.erp).not.toHaveBeenCalled();
});
