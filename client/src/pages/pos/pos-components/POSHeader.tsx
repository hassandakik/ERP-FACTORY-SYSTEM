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
  BookOpen,
  Package,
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

import { PosSaleHeader } from "./PosSaleHeader";
import type { PosDraftsHeader } from "../sale/posSaleContracts";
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
  /** The place being sold from, shown under the title. */
  locationName?: string;
  onImportClick: () => void;
  onShowStockReport: () => void;
  exports: POSHeaderExports;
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
  locationName,
  onImportClick,
  onShowStockReport,
  exports: {
    onInventory: onExportInventory,
    onSummary: onSummaryExport,
    onDetailed: onDetailedExport,
    onTransaction: onExportTransaction,
  },
  drafts: draftsHeader,
}: POSHeaderProps) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(posCatalog);
  const { drafts = [], lastAutosaved, onOpenDialog: onOpenDraftDialog, onUpdateDraft } = draftsHeader ?? {};

  const { t } = useApplicationLanguage();
  const autosaveLabel = useRelativeTime(lastAutosaved);
  const { settingQuery } = useChristmasMode();
  const showSeasonalArtwork =
    settingQuery.data?.enabled === true && (settingQuery.data?.visuals?.effects.gifts ?? true);

  const desktopHeader = (
    <div className="hidden px-4 pt-4 lg:block" data-pos-desktop-header="true">
      <PosSaleHeader
        title={editVoucherId ? mt("pos.editTransaction") : mt("pos.pointOfSale")}
        subtitle={editVoucherId ? t("pos.modern.reviewSale") : (locationName ?? t("pos.modern.createSale"))}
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

                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={onShowStockReport}
                  data-testid="button-pos-stock-report"
                >
                  <Package className="h-4 w-4" />
                  {mt("pos.pOSHeader.stockReport")}
                </Button>
                <Button asChild variant="outline" className="gap-2">
                  <Link href="/pos-daybook" data-testid="link-pos-daybook">
                    <BookOpen className="h-4 w-4" />
                    {mt("pos.pOSHeader.posDaybook")}
                  </Link>
                </Button>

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

                    <DropdownMenuItem onClick={onExportInventory} className="cursor-pointer gap-2">
                      <FileDown className="h-4 w-4" />
                      {mt("pos.pOSHeader.exportInventory")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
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
