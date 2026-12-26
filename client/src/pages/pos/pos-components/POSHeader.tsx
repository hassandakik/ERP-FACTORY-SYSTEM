import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useChristmasMode } from "@/hooks/useChristmasMode";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  FileDown,
  MoreHorizontal,
  Eye,
  Upload,
  Download,
  FileText,
  FileSpreadsheet,
  Save,
  Sheet,
  TreePine,
  Gift,
} from "lucide-react";
import { Link } from "wouter";

import { PosSaleHeader, PosSaleSubmitButton } from "./PosSaleHeader";
import type { PosDraftsHeader, PosSaveAction } from "../sale/posSaleContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

/** The header's spreadsheet exports; the transaction export is offered to admins while editing. */
export interface POSHeaderExports {
  onInventory: () => void;
  onSummary?: () => void;
  onDetailed?: () => void;
  onTransaction?: () => void;
}

export interface POSHeaderProps {
  editVoucherId?: string;
  showPosImport: boolean;
  onImportClick: () => void;
  onShowStockReport: () => void;
  exports: POSHeaderExports;
  save?: PosSaveAction;
  drafts?: PosDraftsHeader;
}

function useRelativeTime(date: Date | null | undefined) {
  const [label, setLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!date) {
      setLabel(null);
      return;
    }
    const update = () => {
      const secs = Math.floor((Date.now() - date.getTime()) / 1000);
      if (secs < 10) setLabel(posText("pos.autosavedJustNow"));
      else if (secs < 60) setLabel(posText("pos.autosavedSAgo", { secs }));
      else setLabel(posText("pos.autosavedMAgo", { floor: Math.floor(secs / 60) }));
    };
    update();
    const id = setInterval(update, 10000);
    return () => clearInterval(id);
  }, [date]);

  return label;
}

export function POSHeader({
  editVoucherId,
  showPosImport,
  onImportClick,
  onShowStockReport,
  exports: {
    onInventory: onExportInventory,
    onSummary: onSummaryExport,
    onDetailed: onDetailedExport,
    onTransaction: onExportTransaction,
  },
  save,
  drafts: draftsHeader,
}: POSHeaderProps) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(posCatalog);
  const { drafts = [], lastAutosaved, onOpenDialog: onOpenDraftDialog, onUpdateDraft } = draftsHeader ?? {};

  const { t } = useApplicationLanguage();
  const autosaveLabel = useRelativeTime(lastAutosaved);
  const { settingQuery } = useChristmasMode();
  const showSeasonalArtwork =
    settingQuery.data?.enabled === true && (settingQuery.data?.visuals?.effects.gifts ?? true);

  const renderPosSaleSubmitButton = () =>
    save && (
      <PosSaleSubmitButton
        onClick={save.onSave}
        disabled={save.pending || !save.hasValidItems || save.blocked}
        data-testid="button-save-sale"
        pending={save.pending}
        pendingLabel={mt("pos.saving2")}
        label={editVoucherId ? mt("pos.update2") : mt("pos.save2")}
      />
    );
  const desktopHeader = (
    <div className="hidden px-4 pt-4 lg:block" data-pos-desktop-header="true">
      <PosSaleHeader
        title={editVoucherId ? mt("pos.editTransaction") : mt("pos.pointOfSale")}
        subtitle={editVoucherId ? t("pos.modern.reviewSale") : t("pos.modern.createSale")}
        decoration={
          showSeasonalArtwork && (
            <div data-pos-seasonal-banner="true" aria-hidden="true">
              <TreePine className="h-10 w-10" />
              <Gift className="h-9 w-9" />
            </div>
          )
        }
        actions={
          <>
            {editVoucherId ? (
              <>{onExportTransaction && <ExportSaleButton onExportTransaction={onExportTransaction} />}</>
            ) : (
              <>
                {autosaveLabel && <span className="text-xs text-muted-foreground">{autosaveLabel}</span>}

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      data-testid="button-pos-options"
                      aria-label={mt("pos.pOSHeader.openPosOptions")}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    {showPosImport && (
                      <DropdownMenuItem onClick={onImportClick} className="cursor-pointer gap-2">
                        <Upload className="h-4 w-4" />
                        {mt("pos.pOSHeader.importSales")}
                      </DropdownMenuItem>
                    )}

                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      onClick={onOpenDraftDialog}
                      className="cursor-pointer gap-2"
                      data-testid="button-load-draft"
                    >
                      <Download className="h-4 w-4" />
                      {mt("pos.pOSHeader.loadDraft")}
                      {drafts.length > 0 ? ` (${drafts.length})` : ""}
                    </DropdownMenuItem>

                    {onUpdateDraft && (
                      <DropdownMenuItem
                        onClick={onUpdateDraft}
                        className="cursor-pointer gap-2"
                        data-testid="button-update-draft"
                      >
                        <Save className="h-4 w-4" />
                        {mt("pos.pOSHeader.updateDraft")}
                      </DropdownMenuItem>
                    )}

                    <DropdownMenuSeparator />

                    <DropdownMenuItem onClick={onSummaryExport} className="cursor-pointer gap-2">
                      <FileText className="h-4 w-4" />
                      {mt("pos.pOSHeader.summaryExport")}
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={onDetailedExport} className="cursor-pointer gap-2">
                      <FileSpreadsheet className="h-4 w-4" />
                      {mt("pos.pOSHeader.detailedExport")}
                    </DropdownMenuItem>

                    <DropdownMenuSeparator />

                    <DropdownMenuItem onClick={onShowStockReport} className="cursor-pointer gap-2">
                      <Eye className="h-4 w-4" />
                      {mt("pos.pOSHeader.stockReport")}
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={onExportInventory} className="cursor-pointer gap-2">
                      <FileDown className="h-4 w-4" />
                      {mt("pos.pOSHeader.exportInventory")}
                    </DropdownMenuItem>

                    <DropdownMenuSeparator />

                    <DropdownMenuItem asChild>
                      <Link href="/pos-daybook" className="flex w-full cursor-pointer items-center gap-2">
                        <MoreHorizontal className="h-4 w-4" />
                        {mt("pos.pOSHeader.posDaybook")}
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
            {renderPosSaleSubmitButton()}
          </>
        }
      />
    </div>
  );

  return (
    <>
      {!editVoucherId && onOpenDraftDialog && (
        <div className="shrink-0 px-3 pt-3 lg:hidden">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full gap-2"
            onClick={onOpenDraftDialog}
            aria-haspopup="dialog"
            data-testid="button-mobile-load-draft"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {mtNode("pos.pOSHeader.savedDrafts", { count: drafts.length })}
          </Button>
        </div>
      )}
      {desktopHeader}
    </>
  );
}

function ExportSaleButton({ onExportTransaction }: { onExportTransaction: (() => void) | undefined }) {
  const { t: mt } = useModuleTranslation(posCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onExportTransaction}
      className="gap-2"
      data-testid="button-export-transaction"
      title={mt("pos.pOSHeader.exportTransactionToExcelAdminDev")}
    >
      <Sheet className="h-4 w-4" />
      {mt("pos.pOSHeader.exportExcel")}
    </Button>
  );
}
