// Extracted from ./SpContainerDetailView.tsx
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, Edit, Truck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SpContainerDetail } from "@/pages/containers/types";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";

export function SpContainerDetailViewSection1({
  title,
  spc,
  formatDisplayDate,
  recordChanges,
  openEdit,
  setShowOffloadDialog,
  exportInvoice,
}: {
  title: string;
  spc: SpContainerDetail;
  formatDisplayDate: (date: Date | string) => string;
  recordChanges: ExistingRecordChangeAccess;
  openEdit: () => void;
  setShowOffloadDialog: React.Dispatch<React.SetStateAction<boolean>>;
  exportInvoice: (includeCosts: boolean) => Promise<void>;
}) {
  return (
    <PageHeader
      title={<span data-testid="text-container-number">Container {title}</span>}
      backTarget="/containers"
      meta={
        <>
          <Badge
            variant={spc.status === "offloaded" ? "secondary" : "default"}
            data-testid={"badge-sp-status-" + spc.id}
          >
            {spc.status === "offloaded" ? "OFFLOADED" : "OTW"}
          </Badge>
          <span>
            Invoice {spc.invoiceNumber} · {spc.invoiceDate ? formatDisplayDate(spc.invoiceDate) : "—"}
          </span>
        </>
      }
    >
      {recordChanges.allowed && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2" data-testid="button-actions-dropdown">
              Actions <ChevronDown className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {spc.status === "open" && (
              <>
                <DropdownMenuItem onClick={openEdit} data-testid="button-sp-edit">
                  <Edit className="h-4 w-4 mr-2" /> Edit Container
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowOffloadDialog(true)} data-testid="button-sp-offload">
                  <Truck className="h-4 w-4 mr-2" /> Offload Container
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <ReportExportMenu
        align="start"
        data-testid="button-export-dropdown"
        options={[
          {
            id: "container-full",
            label: "Export Excel (Full)",
            kind: "excel",
            testId: "button-export-excel",
            onSelect: () => exportInvoice(true),
          },
          {
            id: "container-no-cost",
            label: "Export Excel (No Cost / Freight)",
            kind: "excel",
            testId: "button-export-no-cost",
            onSelect: () => exportInvoice(false),
          },
          {
            // The container page's print hook saves a no-cost PDF, so the
            // item says what it produces (owner decision 10).
            id: "container-print",
            label: "Export PDF",
            kind: "pdf",
            testId: "button-export-pdf",
            onSelect: () => window.print(),
          },
        ]}
      />
    </PageHeader>
  );
}
