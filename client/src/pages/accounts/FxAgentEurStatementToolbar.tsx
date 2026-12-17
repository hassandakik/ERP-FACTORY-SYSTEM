// Extracted from ./FxAgentEurStatement.tsx
import { Clock, FileDown, FileSpreadsheet, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import type { EurStatement } from "@/pages/accounts/fxEurStatementUrlTypes";
import type { useFxAgentEurStatementState } from "./fxEurStatementUrl";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";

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
  deleteMutation: UseMutationResult<number, Error, number[], unknown>;
  setConfirmDelete: Dispatch<SetStateAction<boolean>>;
  showDeleted: boolean;
  setShowDeleted: Dispatch<SetStateAction<boolean>>;
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
  exportUrl: (extension: string) => string;
}) {
  const { toast } = useToast();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h4 className="font-semibold text-sm">EUR Transactions</h4>
        <p className="text-xs text-muted-foreground">
          Native EUR conversions and payments. Historical USD vouchers stay in the USD tab.
        </p>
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
            <Trash2 className="w-4 h-4 me-1" /> Delete Selected ({selectedPayments.length})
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
          <Clock className="w-4 h-4 me-1" /> {showDeleted ? "Hide Deleted" : "Show Deleted"}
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
                title: "Export failed",
                description: error instanceof Error ? error.message : "Please try again.",
                variant: "destructive",
              });
            }
          })}
          data-testid="fx-agent-export-eur-pdf"
        >
          <FileDown className="w-4 h-4 me-1" /> EUR PDF
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(exportUrl(".xlsx"), "_blank")}
          data-testid="fx-agent-export-eur-excel"
        >
          <FileSpreadsheet className="w-4 h-4 me-1" /> EUR Excel
        </Button>
      </div>
    </div>
  );
}
