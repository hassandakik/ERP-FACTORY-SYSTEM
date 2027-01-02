import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { API } from "@/lib/api/endpoints";
import { useRef } from "react";
import { useLocation } from "wouter";
import { gcOffloadIdFromView } from "@shared/goldenCoastDaybookIds";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { voidAsync } from "@/lib/voidAsync";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";
import { useSaveAction } from "@/hooks/use-save-action";
import { reversedDescription } from "./goldenCoastReversedText";

export function GoldenCoastReverseOffload({ offload }: { offload: OffloadDetailData }) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  const role = useOptionalCompany()?.selectedCompany?.role;
  const [, navigate] = useLocation();
  const submitting = useRef(false);
  const sourceId = gcOffloadIdFromView(offload.id);
  const mutation = useSaveAction({
    mutationFn: async (reason: string) => {
      if (sourceId === null) throw new Error(t("offload-detail.invalidGoldenCoastOffload"));
      const requestId = crypto.randomUUID();
      const response = await apiRequest("POST", `${API.sp.offloads.path}/${sourceId}/reverse`, {
        reason,
        confirmation: "REVERSE SP OFFLOAD",
        idempotencyKey: requestId,
        clientRequestId: requestId,
        reversalDate: offload.offloadedAt.slice(0, 10),
      });
      return response.json();
    },
    invalidate: [
      {
        predicate: ({ queryKey }) =>
          /^\/api\/(?:sp\/|offloads|containers|daybook|tracking|inventory|stock|vouchers|ledger-accounts|accounts|account-statement|stats|net-position)/.test(
            String(queryKey[0])
          ),
      },
    ],
    waitForRefresh: true,
    success: (reply) => ({ title: t("offload-detail.offloadReversed"), description: reversedDescription(reply) }),
    onSaved: () => navigate("/tracking"),
    errorTitle: t("offload-detail.offloadNotReversed"),
  });
  if (sourceId === null || !hasRolePermission(role, "system.admin")) return null;
  const reverse = async () => {
    if (submitting.current) return;
    submitting.current = true;
    try {
      const confirmed = await confirmAction({
        title: t("offload-detail.reverseOffload2"),
        description: t("offload-detail.thisReversesTheOriginal"),
        tone: "destructive",
        confirmText: t("offload-detail.reverseOffload"),
        details: [{ label: t("offload-detail.container"), value: offload.containerNumber }],
      });
      if (confirmed)
        await mutation.mutateAsync("Reverse Golden Coast offload from offload detail").catch(() => undefined);
    } finally {
      submitting.current = false;
    }
  };
  return (
    <Button
      variant="destructive"
      disabled={mutation.isPending}
      onClick={voidAsync(reverse)}
      data-testid="button-reverse-golden-coast-offload"
    >
      {t("offload-detail.reverseOffload")}
    </Button>
  );
}
