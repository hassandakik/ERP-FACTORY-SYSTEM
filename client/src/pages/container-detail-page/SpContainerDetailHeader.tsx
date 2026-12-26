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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

export function SpContainerDetailHeader({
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
  const { t, tNode } = useModuleTranslation(containerDetailPageCatalog);
  return (
    <PageHeader
      title={<span data-testid="text-container-number">{tNode("container-detail-page.container", { title })}</span>}
      backTarget="/containers"
      meta={
        <>
          <OffloadedSection spc={spc} />
          <span>
            {tNode("container-detail-page.invoice", {
              invoiceNumber: spc.invoiceNumber,
              value: spc.invoiceDate ? formatDisplayDate(spc.invoiceDate) : "—",
            })}
          </span>
        </>
      }
    >
      {recordChanges.allowed && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2" data-testid="button-actions-dropdown">
              {t("container-detail-page.actions")} <ChevronDown className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {spc.status === "open" && (
              <>
                <DropdownMenuItem onClick={openEdit} data-testid="button-sp-edit">
                  <Edit className="h-4 w-4 me-2" /> {t("container-detail-page.editContainer")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowOffloadDialog(true)} data-testid="button-sp-offload">
                  <Truck className="h-4 w-4 me-2" /> {t("container-detail-page.offloadContainer")}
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
            label: t("container-detail-page.exportExcelFull"),
            kind: "excel",
            testId: "button-export-excel",
            onSelect: () => exportInvoice(true),
          },
          {
            id: "container-no-cost",
            label: t("container-detail-page.exportExcelNoCost"),
            kind: "excel",
            testId: "button-export-no-cost",
            onSelect: () => exportInvoice(false),
          },
          {
            // The container page's print hook saves a no-cost PDF, so the
            // item says what it produces (owner decision 10).
            id: "container-print",
            label: t("container-detail-page.exportPdf"),
            kind: "pdf",
            testId: "button-export-pdf",
            onSelect: () => window.print(),
          },
        ]}
      />
    </PageHeader>
  );
}

function OffloadedSection({ spc }: { spc: SpContainerDetail }) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  return (
    <Badge variant={spc.status === "offloaded" ? "secondary" : "default"} data-testid={"badge-sp-status-" + spc.id}>
      {spc.status === "offloaded" ? t("container-detail-page.offloaded") : "OTW"}
    </Badge>
  );
}
