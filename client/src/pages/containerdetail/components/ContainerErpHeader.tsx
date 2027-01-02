// Extracted from ./ContainerDetailErpView.tsx
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import {
  FileText,
  Truck,
  Trash2,
  HandCoins,
  RotateCcw,
  Edit,
  Download,
  Printer,
  Upload,
  ChevronDown,
  RefreshCw,
  ExternalLink,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export function ContainerErpHeader({
  m,
  v,
  containerData,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  containerData: NonNullable<ContainerDetailErpViewModel["containerData"]>;
}) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  return (
    <QuietPageHeader
      title={<ContainerNumber container={v.container} />}
      backTarget={m.backUrl}
      meta={
        <>
          <StatusSection v={v} />
          <SupplierName supplier={v.supplier} />
          <span>{tNode("containers.imported", { importDate: m.formatDisplayDate(v.container.importDate) })}</span>
        </>
      }
    >
      {/* View Offload button — only shown on offloaded containers */}
      {v.container.status === "OFFLOADED" && containerData?.offloadId && (
        <Button
          variant="outline"
          className="gap-2"
          onClick={() =>
            m.setLocation(
              `${m.backUrl.startsWith("/properties") ? "/properties" : ""}/offloads/${containerData.offloadId}`
            )
          }
          data-testid="button-view-offload"
        >
          <ExternalLink className="w-4 h-4" />
          {t("containers.viewOffload")}
        </Button>
      )}
      {m.linkedTrade?.received && (
        <span className="text-sm text-muted-foreground">
          {tNode("containers.received", { postingDate: m.formatDisplayDate(m.linkedTrade.received.postingDate) })}
        </span>
      )}
      {/* Actions dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="gap-2" data-testid="button-actions-dropdown">
            {t("containers.actions")}
            <ChevronDown className="w-4 h-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <ContainerActionsMenuItems m={m} v={v} />
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Export dropdown */}
      <ContainerExportMenu m={m} />

      {!m.isPropertiesContainer && !m.linkedTrade && m.canChangeExistingRecords && (
        <Button
          variant="destructive"
          onClick={voidAsync(m.handleDeleteContainer)}
          disabled={m.deleteContainerMutation.isPending}
          className="gap-2"
          data-testid="button-delete-container"
        >
          <Trash2 className="w-4 h-4" />
          <span className="hidden sm:inline">{t("containers.deleteContainer")}</span>
          <span className="sm:hidden">{t("containers.delete")}</span>
        </Button>
      )}
    </QuietPageHeader>
  );
}

function ContainerNumber({ container }: Pick<ContainerErpView, "container">) {
  const { tNode } = useModuleTranslation(containersCatalog);
  return (
    <span data-testid="text-container-number">
      {tNode("containers.container", { containerNumber: container.containerNumber })}
    </span>
  );
}

function SupplierName({ supplier }: Pick<ContainerErpView, "supplier">) {
  if (!supplier) return null;
  return (
    <span data-testid="text-supplier">
      {supplier.legalName}
      {supplier.code && ` · ${supplier.code}`}
    </span>
  );
}

function StatusSection({ v }: { v: ContainerErpView }) {
  return (
    <Badge
      variant={v.container.status === "OTW" ? "warning" : v.container.status === "OFFLOADED" ? "success" : "outline"}
      className="shrink-0"
      data-testid="badge-status"
    >
      {v.container.status}
    </Badge>
  );
}

type HeaderProps = { m: ContainerDetailErpViewModel; v: ContainerErpView };

function canSellContainer({ m, v }: HeaderProps) {
  return (
    !m.isPropertiesContainer &&
    (!m.linkedTrade ||
      (m.linkedTrade.destinationView && m.linkedTrade.saleAvailable && v.container.status === "OFFLOADED")) &&
    !m.containerSale &&
    m.canCreate("POST", "/api/container-sales")
  );
}

function canCorrectLinkedOffload({ m, v }: HeaderProps) {
  return (
    !m.isPropertiesContainer &&
    m.linkedTrade?.destinationView &&
    m.linkedTrade.correctionAvailable &&
    m.canChangeExistingRecords &&
    v.container.status === "OFFLOADED"
  );
}

function containerActionVisibility({ m, v }: HeaderProps) {
  const ownsLegacyActions = !m.isPropertiesContainer && !m.linkedTrade && m.canChangeExistingRecords;
  return {
    syncVoucher: !m.isPropertiesContainer && !m.linkedTrade && m.isDeveloper && m.canChangeExistingRecords,
    sell: canSellContainer({ m, v }),
    offload:
      !m.isPropertiesContainer &&
      m.canChangeExistingRecords &&
      (m.linkedTrade ? v.container.status === "OTW" : v.container.status !== "OFFLOADED"),
    correctLinked: canCorrectLinkedOffload({ m, v }),
    editOffload: ownsLegacyActions && v.container.status === "OFFLOADED",
  };
}

function ContainerActionsMenuItems({ m, v }: HeaderProps) {
  const { t } = useModuleTranslation(containersCatalog);
  const vis = containerActionVisibility({ m, v });
  return (
    <>
      {vis.syncVoucher && (
        <>
          <DropdownMenuItem
            onClick={() => m.syncVoucherMutation.mutate()}
            disabled={m.syncVoucherMutation.isPending}
            data-testid="button-sync-voucher"
          >
            <RefreshCw className="w-4 h-4 me-2" />
            {m.syncVoucherMutation.isPending ? t("containers.syncing") : t("containers.syncSupplierBalance")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem
        onClick={() =>
          m.setLocation(
            `${m.backUrl.startsWith("/properties") ? "/properties" : ""}/containers/${m.containerId}/verification`
          )
        }
        data-testid="button-verify-container"
      >
        <FileText className="w-4 h-4 me-2" />
        {t("containers.verify")}
      </DropdownMenuItem>
      {vis.sell && (
        <DropdownMenuItem onClick={() => m.setShowSellDialog(true)} data-testid="button-sell-container">
          <HandCoins className="w-4 h-4 me-2" />
          {t("containers.sellContainer")}
        </DropdownMenuItem>
      )}
      {vis.offload && (
        <DropdownMenuItem onClick={() => m.setShowOffloadDialog(true)} data-testid="button-offload-container">
          <Truck className="w-4 h-4 me-2" />
          {t("containers.offloadContainer")}
        </DropdownMenuItem>
      )}
      {vis.correctLinked && (
        <DropdownMenuItem onClick={() => m.setShowOffloadDialog(true)} data-testid="button-correct-linked-offload">
          <Edit className="w-4 h-4 me-2" /> {t("containers.editReverseLinked")}
        </DropdownMenuItem>
      )}
      {vis.editOffload && (
        <>
          <DropdownMenuItem onClick={() => m.setShowOffloadDialog(true)} data-testid="button-edit-offload">
            <Edit className="w-4 h-4 me-2" />
            {t("containers.editOffload")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              m.setPendingDelete(() => () => m.reverseOffloadMutation.mutate(parseInt(m.containerId ?? "")))
            }
            disabled={m.reverseOffloadMutation.isPending}
            data-testid="button-reverse-offload"
          >
            <RotateCcw className="w-4 h-4 me-2" />
            {t("containers.reverseOffload")}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

function ContainerExportMenu({ m }: { m: ContainerDetailErpViewModel }) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="gap-2" data-testid="button-export-dropdown">
          <Download className="w-4 h-4" />
          {t("containers.export")}
          <ChevronDown className="w-4 h-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onClick={voidAsync(m.handleExportContainer)} data-testid="button-export-excel">
          <Download className="w-4 h-4 me-2" />
          {t("containers.fullExport")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(m.handleExportContainerNoCost)} data-testid="button-export-no-cost">
          <Download className="w-4 h-4 me-2" />
          {t("containers.noCostFreightExport")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(m.handlePrint)} data-testid="button-export-pdf">
          <Printer className="w-4 h-4 me-2" />
          {t("containers.exportPdf")}
        </DropdownMenuItem>
        {!m.isPropertiesContainer && !m.linkedTrade && m.canChangeExistingRecords && <DropdownMenuSeparator />}
        {!m.isPropertiesContainer && !m.linkedTrade && m.canChangeExistingRecords && (
          <DropdownMenuItem
            onClick={() => {
              m.setPriceImportPreview(null);
              m.setPriceImportError(null);
              m.setShowPriceImportDialog(true);
            }}
            data-testid="button-import-pricing"
          >
            <Upload className="w-4 h-4 me-2" />
            {t("containers.importPricingExcelLabel")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
