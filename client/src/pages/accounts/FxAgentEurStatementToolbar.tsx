// Extracted from ./FxAgentEurStatement.tsx
import { Clock, FileDown, FileSpreadsheet, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import type { EurStatement } from "@/pages/accounts/fxEurStatementUrlTypes";
import type { useFxAgentEurStatementState } from "./fxEurStatementUrl";
import type { ClientErrorLike } from "@/lib/clientError";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function FxAgentEurStatementToolbar({
  data,
  selectedPayments,
  deleteMutation,
  setConfirmDelete,
  showDeleted,
  setShowDeleted,
  setSelectedIds,
  exportUrl,
}: {
  data: EurStatement;
  selectedPayments: ReturnType<typeof useFxAgentEurStatementState>["selectedPayments"];
  deleteMutation: UseMutationResult<number, ClientErrorLike, number[], unknown>;
  setConfirmDelete: Dispatch<SetStateAction<boolean>>;
  showDeleted: boolean;
  setShowDeleted: Dispatch<SetStateAction<boolean>>;
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
  exportUrl: (extension: string) => string;
}) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const { toast } = useToast();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h4 className="font-semibold text-sm">{t("accounts.eurTransactions")}</h4>
        <p className="text-xs text-muted-foreground">{t("accounts.nativeEurConversions")}</p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground">
          {data.fromDate || data.activatedOn} — {data.toDate}
        </span>
        {selectedPayments.length > 0 && (
          <Button
            size="sm"
            variant="destructive"
            disabled={deleteMutation.isPending}
            onClick={() => setConfirmDelete(true)}
            data-testid="fx-agent-eur-delete-selected"
          >
            <Trash2 className="w-4 h-4 me-1" />{" "}
            {tNode("accounts.deleteSelectedLabel", { count: selectedPayments.length })}
          </Button>
        )}
        <Button
          size="sm"
          variant={showDeleted ? "secondary" : "outline"}
          onClick={() => {
            setShowDeleted((v) => !v);
            setSelectedIds(new Set());
          }}
          data-testid="fx-agent-eur-show-deleted"
        >
          <Clock className="w-4 h-4 me-1" /> {showDeleted ? t("accounts.hideDeleted") : t("accounts.showDeleted")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={voidAsync(async () => {
            try {
              await downloadFromUrl(exportUrl(".pdf"), {
                fileName: exportFileName("EUR statement", "pdf", {
                  from: data.fromDate || data.activatedOn,
                  to: data.toDate,
                }),
              });
            } catch (error) {
              toast({
                title: t("accounts.exportFailed"),
                description: error instanceof Error ? error.message : t("accounts.pleaseTryAgain"),
                variant: "destructive",
              });
            }
          })}
          data-testid="fx-agent-export-eur-pdf"
        >
          <FileDown className="w-4 h-4 me-1" /> {t("accounts.eurPdf")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(exportUrl(".xlsx"), "_blank")}
          data-testid="fx-agent-export-eur-excel"
        >
          <FileSpreadsheet className="w-4 h-4 me-1" /> {t("accounts.eurExcel")}
        </Button>
      </div>
    </div>
  );
}
