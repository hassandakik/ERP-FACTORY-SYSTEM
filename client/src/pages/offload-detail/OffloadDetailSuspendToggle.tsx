import { formatQuantity } from "@/lib/format";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./OffloadDetail.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { PauseCircle, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { type OffloadDetailData } from "./OffloadDetailChargeRow";
import type { UseMutationResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";

export function OffloadDetailSuspendToggle({
  offload,
  toggleOptionalMutation,
}: {
  offload: OffloadDetailData;
  toggleOptionalMutation: UseMutationResult<Response, ClientErrorLike, void, unknown>;
}) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant={offload.optional ? "default" : "outline"}
          className="gap-2"
          data-testid="button-toggle-optional"
          disabled={toggleOptionalMutation.isPending}
        >
          {offload.optional ? (
            <>
              <PlayCircle className="w-4 h-4" /> {t("offload-detail.restoreOffload")}
            </>
          ) : (
            <>
              <PauseCircle className="w-4 h-4" /> {t("offload-detail.suspendOffload")}
            </>
          )}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {offload.optional ? t("offload-detail.restoreOffloadLabel") : t("offload-detail.suspendOffloadLabel")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {offload.optional
              ? t("offload-detail.reAddAllBales", { totalBales: String(formatQuantity(Number(offload.totalBales))) })
              : t("offload-detail.removeAllBalesStock", {
                  totalBales: String(formatQuantity(Number(offload.totalBales))),
                })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{uiLabel("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => toggleOptionalMutation.mutate()}
            className={offload.optional ? "" : "bg-destructive text-destructive-foreground hover:bg-destructive/90"}
          >
            {offload.optional ? t("offload-detail.restore") : t("offload-detail.suspend")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
