// Extracted from ./SpOffloadDialog.tsx: state, queries and handlers for SpOffloadDialog.
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest, getAppDate } from "@/lib/queryClient";
import { isGoldenCoastOffloadChargeAccount } from "@shared/goldenCoastOffloadChargeAccounts";
import { FRESH_START_OTW_SOURCE_NAME } from "@shared/goldenCoastOtwSource";
import type {
  ChargeLine,
  SpSetupStatus,
  SpLedgerAccount,
  SpLocationOption,
  ParentAgentOption,
} from "./spOffloadDialogTypes";
import type { SpOffloadDialogProps } from "./SpOffloadDialog";
import { spContainerInvoiceChargeLines } from "@shared/spContainerInvoiceCharges";
import { API } from "@/lib/api/endpoints";
import { offloadText } from "@/i18n/catalog/offload";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function chargePaymentAccountKey(charge: ChargeLine): string {
  return charge.creditBankAccountId
    ? `bank-${charge.creditBankAccountId}`
    : charge.creditLedgerAccountId
      ? `ledger-${charge.creditLedgerAccountId}`
      : "";
}

export function withChargePaymentAccount(charge: ChargeLine, value: string): ChargeLine {
  const [kind, id] = value.split("-");
  return {
    ...charge,
    creditBankAccountId: kind === "bank" ? id : "",
    creditLedgerAccountId: kind === "ledger" ? id : "",
  };
}

interface OffloadEntry {
  containerId: number;
  offloadDate: string;
  selectedLocationId: string;
  chargeLines: ChargeLine[];
}

function postSpOffload({ containerId, offloadDate, selectedLocationId, chargeLines }: OffloadEntry) {
  return apiRequest("POST", "/api/sp/offload", {
    containerId,
    offloadDate,
    locationId: selectedLocationId,
    chargeLines: chargeLines.filter((c) => parseFloat(c.amountUsd || "0") > 0),
  });
}

/** Fresh-start goods post through their own endpoint; the request id makes a retry safe. */
function postFreshStartOffload(
  { containerId, offloadDate, selectedLocationId, chargeLines }: OffloadEntry,
  clientRequestId: string
) {
  const active = chargeLines.filter((charge) => Number(charge.amountUsd) > 0);
  return apiRequest("POST", "/api/sp/golden-coast/phase8/offload", {
    clientRequestId,
    containerId,
    locationId: Number(selectedLocationId),
    offloadDate,
    charges: active.map((charge) => {
      const [kind, id] = chargePaymentAccountKey(charge).split("-");
      return {
        chargeType: charge.chargeType === "duty" || charge.chargeType === "transport" ? charge.chargeType : "other",
        description: charge.description,
        amountUsd: charge.amountUsd,
        fundingAccount: { kind, id: Number(id) },
      };
    }),
  });
}

type FundingOption = { id: string; name: string };

/** Bank accounts in use, and the ledger accounts that may pay an offload charge. */
function chargeFundingOptions(statusData: SpSetupStatus | undefined, ledgerAccounts: SpLedgerAccount[]) {
  const options: FundingOption[] = [
    ...(statusData?.bankAccounts ?? [])
      .filter((account) => account.active === true && !account.deletedAt)
      .map((account) => ({ id: "bank-" + account.id, name: account.bankName })),
    ...ledgerAccounts
      .filter((account) =>
        isGoldenCoastOffloadChargeAccount({
          ...account,
          subType:
            account.subType ?? statusData?.spAccounts?.find((role) => String(role.id) === String(account.id))?.subType,
        })
      )
      .map((account) => ({ id: "ledger-" + account.id, name: account.name })),
  ];
  return options;
}

/** Every amount is a plain money value, and every charge with an amount has an account to pay it. */
function chargesCanBePosted(chargeLines: ChargeLine[], fundingOptions: FundingOption[]): boolean {
  const validCharges = chargeLines.every(
    (charge) =>
      charge.amountUsd === "" ||
      (/^\d+(?:\.\d{1,2})?$/.test(charge.amountUsd) && Number.isFinite(Number(charge.amountUsd)))
  );
  const activeCharges = chargeLines.filter((charge) => Number(charge.amountUsd) > 0);
  const hasValidFunding = activeCharges.every((charge) =>
    fundingOptions.some((account) => account.id === chargePaymentAccountKey(charge))
  );
  return validCharges && hasValidFunding;
}

export function useSpOffloadDialogModel({
  open,
  onOpenChange,
  container,
  onSuccess,
}: {
  open: SpOffloadDialogProps["open"];
  onOpenChange: SpOffloadDialogProps["onOpenChange"];
  container: SpOffloadDialogProps["container"];
  onSuccess: SpOffloadDialogProps["onSuccess"];
}) {
  const { toast } = useToast();
  // Offloading posts against an existing container; read-only roles never do it.
  const recordChanges = useExistingRecordChangeAccess();
  const [offloadDate, setOffloadDate] = useState(getAppDate());
  const [chargeLines, setChargeLines] = useState<ChargeLine[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [phase8RequestId, setPhase8RequestId] = useState(() => crypto.randomUUID());
  const freshStartOtw = container?.supplierName === FRESH_START_OTW_SOURCE_NAME;
  useEffect(() => {
    if (!open) return;
    setOffloadDate(getAppDate());
    setSelectedLocationId("");
    setChargeLines([]);
    setPhase8RequestId(crypto.randomUUID());
  }, [open, container?.id]);

  const { data: statusData, isError: statusError } = useQuery<SpSetupStatus>({
    queryKey: ["/api/sp/setup/status"],
    enabled: open,
  });

  const { data: ledgerAccounts = [], isError: accountsError } = useQuery<SpLedgerAccount[]>({
    queryKey: [API.ledgerAccounts.picker.path],
    enabled: open,
  });

  const { data: locationsList = [], isError: locationsError } = useQuery<SpLocationOption[]>({
    queryKey: [API.locations.list.path],
    enabled: open,
  });

  const { data: parentAgents = [] } = useQuery<ParentAgentOption[]>({
    queryKey: ["/api/sp/parent-agents"],
    enabled: open && !freshStartOtw && !!container,
  });

  const fundingOptions = chargeFundingOptions(statusData, ledgerAccounts);
  const locationValid = locationsList.some(
    (location) => String(location.id) === selectedLocationId && location.active !== false && !location.deletedAt
  );
  const canSubmitFreshStart =
    !!offloadDate && locationValid && !locationsError && chargesCanBePosted(chargeLines, fundingOptions);

  // Declared above the `!container` guard below so the hook count stays constant.
  // `container` is a prop, so it can go from set to null (or back) while this
  // dialog is mounted; with the mutation declared after the guard that changed
  // how many hooks ran between renders, which React fails on. Nothing here reads
  // `container` during render — `mutationFn` only runs on mutate(), which is
  // unreachable while the guard is returning null.
  const offloadMutation = useMutation({
    mutationFn: () => {
      if (!recordChanges.allowed) return Promise.reject(new Error(recordChanges.reason ?? ""));
      if (!container) return Promise.reject(new Error(offloadText("offload.noContainerSelected")));
      if (!selectedLocationId) {
        toast({ title: offloadText("offload.selectALocation2"), variant: "destructive" });
        return Promise.reject(new Error(offloadText("offload.selectALocation2")));
      }
      const offload = { containerId: container.id, offloadDate, selectedLocationId, chargeLines };
      if (!freshStartOtw) return postSpOffload(offload);
      if (!canSubmitFreshStart) {
        return Promise.reject(new Error(offloadText("offload.checkTheOffloadDate")));
      }
      return postFreshStartOffload(offload, phase8RequestId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/containers"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/sp/stock"] });
      if (freshStartOtw)
        void queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            /^\/api\/(?:sp\/containers|offloads|daybook|tracking|inventory|stock|vouchers|accounts|ledger-accounts|stats|net-position)/.test(
              String(queryKey[0])
            ),
        });
      toast({ title: offloadText("offload.offloadRecorded"), description: offloadText("offload.goodsOtwReversedAnd") });
      onOpenChange(false);
      setChargeLines([]);
      setSelectedLocationId("");
      setPhase8RequestId(crypto.randomUUID());
      onSuccess?.();
    },
    onError: saveErrorToast(toast, { title: offloadText("offload.saveFailed") }),
  });

  return {
    recordChanges,
    offloadDate,
    setOffloadDate,
    chargeLines,
    setChargeLines,
    selectedLocationId,
    setSelectedLocationId,
    freshStartOtw,
    fundingOptions,
    canSubmitFreshStart,
    statusError,
    accountsError,
    locationsError,
    statusData,
    ledgerAccounts,
    locationsList,
    parentAgents,
    offloadMutation,
  };
}

export type SpOffloadDialogModel = ReturnType<typeof useSpOffloadDialogModel>;

export function deriveSpOffloadDialogView({
  container,
  sp,
}: {
  container: NonNullable<SpOffloadDialogProps["container"]>;
  sp: SpOffloadDialogModel;
}) {
  const discountFactor = 1 - parseFloat(String(container.discountPct ?? "0")) / 100;
  const totalQty = (container.lines || []).reduce((s, l) => s + parseFloat(String(l.qty ?? "0")), 0);
  const totalBaseCost = (container.lines || []).reduce(
    (s, l) => s + parseFloat(String(l.qty ?? "0")) * parseFloat(String(l.unitRateUsd ?? "0")) * discountFactor,
    0
  );
  // Supplier-invoice charges stated on the container; the server adds them to this
  // offload itself, so they are shown here but cannot be edited or removed.
  const invoiceCharges = spContainerInvoiceChargeLines(container);
  const invoiceChargesTotal = invoiceCharges.reduce((s, c) => s + c.amountUsd, 0);
  const totalLandedCost = invoiceChargesTotal + sp.chargeLines.reduce((s, c) => s + parseFloat(c.amountUsd || "0"), 0);
  const invoiceTotal = parseFloat(String(container.invoiceTotalUsd ?? "0"));
  const manualCharges = sp.chargeLines.reduce((sum, charge) => sum + (Number(charge.amountUsd) || 0), 0);
  const totalFinalCost = sp.freshStartOtw ? invoiceTotal + manualCharges : totalBaseCost + totalLandedCost;

  const otwAcct = (sp.statusData?.spAccounts || []).find((a) => a.subType === "sp_goods_otw");
  const otwClrAcct = (sp.statusData?.spAccounts || []).find((a) => a.subType === "sp_otw_clearing");
  const stockAcct = (sp.statusData?.spAccounts || []).find((a) => a.subType === "sp_stock");
  const costClrAcct = (sp.statusData?.spAccounts || []).find((a) => a.subType === "sp_cost_clearing");
  const prepaidAcct = (sp.statusData?.spAccounts || []).find((a) => a.subType === "sp_prepaid");
  const prepaidExpAcct = (sp.statusData?.spAccounts || []).find((a) => a.subType === "sp_prepaid_expenses");
  const hadiIcAcct = (sp.statusData?.spAccounts || []).find((a) => a.subType === "sp_hadi_intercompany");

  const activeCharges = sp.chargeLines.filter((c) => parseFloat(c.amountUsd || "0") > 0);
  const agentCharges = activeCharges.filter((c) => c.chargeType === "parent_agent");
  const totalAgentCharges = agentCharges.reduce((s, c) => s + parseFloat(c.amountUsd || "0"), 0);

  const addCharge = () =>
    sp.setChargeLines((prev) => [
      ...prev,
      {
        chargeType: sp.freshStartOtw ? "other" : "paid_now",
        description: "",
        amountUsd: "",
        prepaidChargeId: "",
        creditBankAccountId: "",
        creditLedgerAccountId: "",
        parentAgentAccountId: "",
      },
    ]);

  const removeCharge = (idx: number) => sp.setChargeLines((prev) => prev.filter((_, i) => i !== idx));

  const updateCharge = (idx: number, key: keyof ChargeLine, value: string) =>
    sp.setChargeLines((prev) => prev.map((c, i) => (i === idx ? { ...c, [key]: value } : c)));

  return {
    totalQty,
    manualCharges,
    invoiceChargesTotal,
    totalBaseCost,
    invoiceCharges,
    totalLandedCost,
    totalFinalCost,
    invoiceTotal,
    otwAcct,
    otwClrAcct,
    stockAcct,
    costClrAcct,
    prepaidAcct,
    prepaidExpAcct,
    hadiIcAcct,
    activeCharges,
    agentCharges,
    totalAgentCharges,
    addCharge,
    removeCharge,
    updateCharge,
  };
}

export type SpOffloadDialogView = ReturnType<typeof deriveSpOffloadDialogView>;
