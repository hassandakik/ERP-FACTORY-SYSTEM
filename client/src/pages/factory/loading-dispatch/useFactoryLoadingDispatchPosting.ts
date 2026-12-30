// Extracted from ./FactoryLoadingDispatchPostingPanel.tsx
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import { useState, type Dispatch, type SetStateAction } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

interface Preview {
  status: string;
  canEdit: boolean;
  chargeFingerprint: string;
  source: {
    baleCount: number;
    goodsSubtotal: string;
    totalWeightKg: string;
    sourceFingerprint: string;
    closureRevision: number;
  } | null;
  totals: {
    goodsSubtotal: string;
    billableChargesTotal: string;
    discountTotal: string;
    internalExpenseTotal: string;
    customerTotal: string;
  } | null;
  sourceError: { message: string } | null;
}

interface Posting {
  revision: number;
  kind: string;
  amount: string;
  voucherIds: number[];
  postedAt: string;
  reason?: string | null;
}

interface History {
  financial: {
    id: number;
    status: string;
    postingRevision: number;
    goodsSubtotal: string;
    billableChargesTotal: string;
    discountTotal: string;
    customerTotal: string;
    postedAt: string | null;
    valuationDate: string | null;
  } | null;
  postings: Posting[];
  events: Array<{ eventType: string; actorUsername: string; createdAt: string; reason?: string | null }>;
}

export interface Props {
  orderId: number;
  dispatchId: number;
  companyId: number | null | undefined;
  status: string;
  role: string;
}

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "include", cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.message || factoryLoadingText("factory-loading.couldNotLoadFinancial"));
  return data as T;
}

export const roleCanPost = (role: string) => hasRolePermissionIgnoringCase(role.trim(), "company.privileged");

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : factoryLoadingText("factory-loading.postingFailed");

export function useFactoryLoadingDispatchPosting(
  orderId: Props["orderId"],
  dispatchId: Props["dispatchId"],
  companyId: Props["companyId"],
  role: Props["role"],
  status: Props["status"]
) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const [mode, setMode] = useState<"post" | "reverse" | null>(null);
  const base = "/api/factory/customer-orders/" + orderId + "/loading-dispatches/" + dispatchId;
  const previewUrl = base + "/financial-preview";
  const historyUrl = base + "/financial-history";
  const enabled = Boolean(companyId) && roleCanPost(role) && status === "CLOSED";
  const preview = useQuery<Preview>({
    queryKey: companyQueryKey(previewUrl, companyId),
    queryFn: () => read<Preview>(previewUrl),
    enabled,
    refetchInterval: mode ? false : 30_000,
  });
  const history = useQuery<History>({
    queryKey: companyQueryKey(historyUrl, companyId),
    queryFn: () => read<History>(historyUrl),
    enabled,
    refetchInterval: mode ? false : 30_000,
  });
  const financialStatus = history.data?.financial?.status ?? preview.data?.status ?? "DRAFT";
  const editable = Boolean(preview.data?.canEdit && preview.data.source && preview.data.totals);
  const canPost = enabled && editable && (financialStatus === "DRAFT" || financialStatus === "REVERSED");
  const canReverse = enabled && financialStatus === "POSTED";
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: companyQueryKey(previewUrl, companyId) });
    void queryClient.invalidateQueries({ queryKey: companyQueryKey(historyUrl, companyId) });
  };
  const mutation = useMutation({
    mutationFn: async () => {
      if (!mode) throw new Error(t("factory-loading.explicitConfirmationRequired"));
      if (mode === "post") {
        if (!preview.data?.source || !preview.data.totals || !canPost) {
          throw new Error(t("factory-loading.refreshTheSignedPreview"));
        }
        const response = await apiRequest("POST", base + "/financial-finalize", {
          confirm: true,
          sourceFingerprint: preview.data.source.sourceFingerprint,
          chargeFingerprint: preview.data.chargeFingerprint,
        });
        return response.json();
      }
      if (!canReverse) throw new Error(t("factory-loading.thisTripIsNot"));
      const response = await apiRequest("POST", base + "/financial-reverse", {
        confirm: true,
        reason: "Trip financial reversal confirmed by the operator",
      });
      return response.json();
    },
    onSuccess: createMutationOnSuccess({ mode, setMode, toast, t }),
    onError: (e) => {
      refresh();
      toast({ title: t("factory-loading.financialActionRefused"), description: errorText(e), variant: "destructive" });
    },
  });
  const submitDisabled = mutation.isPending || !mode || (mode === "post" ? !canPost : !canReverse);
  const [exportingInvoice, setExportingInvoice] = useState(false);
  const exportTripInvoice = async (includeCosts: boolean) => {
    setExportingInvoice(true);
    try {
      const url =
        "/api/factory/customer-orders/" +
        orderId +
        "/loading-dispatches/order-overview/trips/" +
        dispatchId +
        "/invoice.xlsx?includeCosts=" +
        String(includeCosts);
      await downloadFromUrl(url, {
        fileName: exportFileName("factory trip invoice " + dispatchId, "xlsx"),
        preferLocalFileName: true,
      });
      toast({
        title: includeCosts ? t("factory-loading.tripInvoiceWithCosts") : t("factory-loading.tripInvoiceWithoutCosts"),
      });
    } catch (error) {
      toast({ title: t("factory-loading.exportFailed"), description: errorText(error), variant: "destructive" });
    } finally {
      setExportingInvoice(false);
    }
  };
  return {
    mode,
    setMode,
    enabled,
    preview,
    history,
    financialStatus,
    canPost,
    mutation,
    submitDisabled,
    exportingInvoice,
    exportTripInvoice,
  };
}

function createMutationOnSuccess({
  mode,
  setMode,
  toast,
  t,
}: {
  mode: "reverse" | "post" | null;
  setMode: Dispatch<SetStateAction<"reverse" | "post" | null>>;
  toast: ReturnType<typeof useToast>["toast"];
  t: typeof factoryLoadingText;
}) {
  return () => {
    const action = mode;
    setMode(null);
    void queryClient.invalidateQueries();
    toast({
      title:
        action === "post"
          ? t("factory-loading.tripFinanciallyFinalized")
          : t("factory-loading.tripFinancialPostingReversed"),
      description:
        action === "post"
          ? t("factory-loading.customerReceivableAndCharge")
          : t("factory-loading.theOriginalVouchersRemain"),
    });
  };
}
