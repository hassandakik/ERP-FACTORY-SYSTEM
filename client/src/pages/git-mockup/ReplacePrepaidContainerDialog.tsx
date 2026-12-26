// Extracted from ./AgentCard.tsx
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertTriangle } from "lucide-react";
import { ViewUsd } from "@/components/ViewUsd";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ApiPreviewRow } from "@/pages/git-mockup/types";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

export function ReplacePrepaidContainerDialog({
  replaceTarget,
  setReplaceTarget,
  setReplaceAmountWarning,
  replaceAmountWarning,
  remainingTransitRows,
  replacePrepaidMutation,
}: {
  replaceTarget: { id: number; containerNumber: string; dutyFee: number } | null;
  setReplaceTarget: Dispatch<SetStateAction<{ id: number; containerNumber: string; dutyFee: number } | null>>;
  setReplaceAmountWarning: Dispatch<
    SetStateAction<{ oldAmount: number; newAmount: number; newContainerId: number } | null>
  >;
  replaceAmountWarning: { oldAmount: number; newAmount: number; newContainerId: number } | null;
  remainingTransitRows: ApiPreviewRow[];
  replacePrepaidMutation: UseMutationResult<
    Response,
    ClientErrorLike,
    { oldContainerId: number; newContainerId: number; confirmDifferentAmount?: boolean },
    unknown
  >;
}) {
  const { t, tNode } = useModuleTranslation(gitMockupCatalog);
  return (
    <Dialog
      open={replaceTarget !== null}
      onOpenChange={(open) => {
        if (!open) {
          setReplaceTarget(null);
          setReplaceAmountWarning(null);
        }
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("git-mockup.replacePrepaidContainer")}</DialogTitle>
          <DialogDescription>
            {tNode("git-mockup.selectAnInTransit", {
              containerNumber: <span className="font-mono font-semibold">{replaceTarget?.containerNumber}</span>,
              duty: <ViewUsd value={replaceTarget?.dutyFee ?? 0} precision={0} />,
            })}
          </DialogDescription>
        </DialogHeader>
        {replaceAmountWarning && <ReplacementDutyWarning warning={replaceAmountWarning} />}
        <div className="max-h-64 overflow-y-auto rounded-md border divide-y text-xs">
          {remainingTransitRows.length === 0 ? (
            <p className="py-4 px-3 text-center text-muted-foreground italic">{t("git-mockup.noOtherInTransit")}</p>
          ) : (
            remainingTransitRows.map((r) => {
              const amountsDiffer = Math.abs(r.dutyFee - (replaceTarget?.dutyFee ?? 0)) > 0.01;
              const isWarned = replaceAmountWarning?.newContainerId === r.id;
              return (
                <button
                  key={r.id}
                  data-testid={`button-replace-pick-${r.id}`}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-start hover-elevate ${isWarned ? "bg-amber-50/60 dark:bg-amber-950/20" : ""}`}
                  onClick={() => {
                    if (!replaceTarget) return;
                    if (amountsDiffer && !isWarned) {
                      setReplaceAmountWarning({
                        oldAmount: replaceTarget.dutyFee,
                        newAmount: r.dutyFee,
                        newContainerId: r.id,
                      });
                      return;
                    }
                    replacePrepaidMutation.mutate({
                      oldContainerId: replaceTarget.id,
                      newContainerId: r.id,
                      confirmDifferentAmount: amountsDiffer ? true : undefined,
                    });
                  }}
                  disabled={replacePrepaidMutation.isPending}
                >
                  <span className="font-mono font-semibold text-sky-700 dark:text-sky-300 w-36 shrink-0">
                    {r.containerNumber}
                  </span>
                  <span className="text-muted-foreground grow">{r.supplierCode ?? r.supplierName ?? "—"}</span>
                  <span className="font-mono text-muted-foreground shrink-0">{r.numberPlate ?? ""}</span>
                  <span className="font-semibold text-end shrink-0 w-20">
                    <ViewUsd value={r.dutyFee} precision={0} />
                  </span>
                  {amountsDiffer && <AlertTriangle className="h-3 w-3 text-warning-soft-foreground shrink-0" />}
                </button>
              );
            })
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setReplaceTarget(null);
              setReplaceAmountWarning(null);
            }}
          >
            {t("git-mockup.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReplacementDutyWarning({
  warning,
}: {
  warning: NonNullable<Parameters<typeof ReplacePrepaidContainerDialog>[0]["replaceAmountWarning"]>;
}) {
  const { t, tNode } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground flex items-start gap-2">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-warning-soft-foreground" />
      <div className="flex-1">
        <p className="font-semibold mb-1">{t("git-mockup.dutyAmountsDifferClick")}</p>
        <p>
          {tNode("git-mockup.oldNew", {
            span: (
              <span className="font-mono font-semibold">
                <ViewUsd value={warning.oldAmount} precision={0} />
              </span>
            ),
            span2: (
              <span className="font-mono font-semibold">
                <ViewUsd value={warning.newAmount} precision={0} />
              </span>
            ),
          })}
        </p>
      </div>
    </div>
  );
}
