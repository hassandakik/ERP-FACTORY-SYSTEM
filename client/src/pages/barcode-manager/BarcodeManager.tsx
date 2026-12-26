import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Checkbox } from "@/components/ui/checkbox";
import { Printer, Trash2, Barcode, Check, FileSpreadsheet } from "lucide-react";
import { useBarcodeManagerState } from "./useBarcodeManagerState";
import { confirmDestructive } from "@/components/ConfirmHost";
import { StockReportColumnControls } from "../stock-ledger/stockReportColumnMenus";
import { voidAsync } from "@/lib/voidAsync";
import { UsedBarcodesCard } from "./UsedBarcodesCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodeManagerCatalog, barcodeManagerText, BarcodeManagerMessage } from "@/i18n/catalog/barcode-manager";

export default function BarcodeManager() {
  const { t, tNode } = useModuleTranslation(barcodeManagerCatalog);
  const {
    selectedCompany,
    formatDisplayDate,
    fileInputRef,
    selectedIds,
    setSelectedIds,
    manualBarcode,
    setManualBarcode,
    isLoading,
    isError,
    barcodes,
    refetch,
    deleteBarcode,
    handleFileUpload,
    handlePrint,
    handleSelectAll,
    handleSelectOne,
    handleManualAdd,
    unusedBarcodes,
    usedBarcodes,
    pendingMenus,
    usedMenus,
    visibleUnusedBarcodes,
    visibleUsedBarcodes,
    showMoreUsed,
  } = useBarcodeManagerState();

  if (!selectedCompany) {
    return (
      <div className="w-full min-w-0 max-w-full p-6">
        <Card className="p-8 text-center">
          <p className="text-muted-foreground">{t("barcode-manager.pleaseSelectCompany")}</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-4 p-0 sm:p-4 md:space-y-6 md:p-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        aria-label={t("barcode-manager.importBarcodeFile")}
        className="hidden"
        onChange={handleFileUpload}
      />
      {renderBarcodeManager(fileInputRef, handlePrint, visibleUnusedBarcodes, pendingMenus, selectedIds)}

      <Card className="p-4 md:p-6">
        <h2 className="text-lg font-semibold mb-4">{t("barcode-manager.addBarcodeManually")}</h2>
        <form onSubmit={handleManualAdd} className="flex flex-col sm:flex-row gap-2" noValidate>
          <Input
            placeholder={t("barcode-manager.enterBarcode")}
            value={manualBarcode}
            onChange={(e) => setManualBarcode(e.target.value)}
            className="sm:max-w-md font-mono"
            data-testid="input-manual-barcode"
          />
          <Button type="submit" disabled={!manualBarcode.trim()} data-testid="button-add-barcode">
            {t("barcode-manager.add")}
          </Button>
        </form>
      </Card>

      <Card className="p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-lg font-semibold">
            {tNode("barcode-manager.pendingBarcodes", { count: unusedBarcodes.length })}
          </h2>
          {selectedIds.length > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={voidAsync(async () => {
                if (!(await confirmDestructive("Delete"))) return;
                selectedIds.forEach((id) => deleteBarcode.mutate(id));
                setSelectedIds([]);
              })}
              disabled={deleteBarcode.isPending}
              data-testid="button-delete-selected"
            >
              <Trash2 className="h-4 w-4 me-2" />
              {tNode("barcode-manager.deleteSelected", { count: selectedIds.length })}
            </Button>
          )}
        </div>

        <StockReportColumnControls
          menus={pendingMenus}
          note="Actions use only matching pending barcodes; changing column filters clears selections."
        />
        {isLoading ? (
          <LoadingState />
        ) : isError && barcodes.length === 0 ? (
          <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="py-12" />
        ) : unusedBarcodes.length === 0 ? (
          <EmptyState icon={Barcode} title={t("barcode-manager.noPendingBarcodes")} className="py-12" />
        ) : (
          <>
            <div className="hidden md:block phone-land:hidden">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead className="w-12">
                      <Checkbox
                        checked={
                          selectedIds.length === visibleUnusedBarcodes.length && visibleUnusedBarcodes.length > 0
                        }
                        onCheckedChange={(checked) => handleSelectAll(checked === true)}
                        aria-label={t("barcode-manager.selectAll")}
                        data-testid="checkbox-select-all"
                      />
                    </TableHead>
                    <TableHead>{pendingMenus.render("barcode", "desktop")}</TableHead>
                    <TableHead>{pendingMenus.render("status", "desktop")}</TableHead>
                    <TableHead>{pendingMenus.render("created", "desktop")}</TableHead>
                    <TableHead className="text-end">{t("barcode-manager.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleUnusedBarcodes.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                        {t("barcode-manager.noPendingBarcodesMatch")}
                      </TableCell>
                    </TableRow>
                  )}
                  {visibleUnusedBarcodes.map((barcode) => (
                    <TableRow key={barcode.id} data-testid={`row-barcode-${barcode.id}`}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.includes(barcode.id)}
                          onCheckedChange={(checked) => handleSelectOne(barcode.id, !!checked)}
                          aria-label={t("barcode-manager.selectBarcode", { barcode: String(barcode.barcode) })}
                        />
                      </TableCell>
                      <TableCell className="font-mono font-medium">{barcode.barcode}</TableCell>
                      <TableCell>
                        {barcode.printed ? (
                          <Badge variant="secondary">
                            <Check className="h-3 w-3 me-1" />
                            {t("barcode-manager.printed")}
                          </Badge>
                        ) : (
                          <Badge variant="outline">{t("barcode-manager.notPrinted")}</Badge>
                        )}
                      </TableCell>
                      <TableCell>{formatDisplayDate(barcode.createdAt)}</TableCell>
                      <TableCell className="text-end">
                        <Button
                          aria-label={t("barcode-manager.delete")}
                          variant="ghost"
                          size="icon"
                          onClick={voidAsync(async () => {
                            if (await confirmDestructive("Delete")) deleteBarcode.mutate(barcode.id);
                          })}
                          disabled={deleteBarcode.isPending}
                          data-testid={`button-delete-${barcode.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="md:hidden phone-land:block space-y-3">
              <div className="flex items-center gap-2 mb-2">
                <Checkbox
                  checked={selectedIds.length === visibleUnusedBarcodes.length && visibleUnusedBarcodes.length > 0}
                  onCheckedChange={(checked) => handleSelectAll(checked === true)}
                  aria-label={t("barcode-manager.selectAllMatchingBarcodes")}
                />
                <span className="text-sm text-muted-foreground">{t("barcode-manager.selectAllMatching")}</span>
              </div>
              {visibleUnusedBarcodes.map((barcode) => (
                <Card key={barcode.id} className="p-3" data-testid={`card-barcode-${barcode.id}`}>
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={selectedIds.includes(barcode.id)}
                      onCheckedChange={(checked) => handleSelectOne(barcode.id, !!checked)}
                      aria-label={t("barcode-manager.selectBarcode", { barcode: String(barcode.barcode) })}
                      className="mt-1"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-sm">{barcode.barcode}</span>
                        <Button
                          aria-label={t("barcode-manager.delete")}
                          variant="ghost"
                          size="icon"
                          onClick={voidAsync(async () => {
                            if (await confirmDestructive("Delete")) deleteBarcode.mutate(barcode.id);
                          })}
                          disabled={deleteBarcode.isPending}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        {barcode.printed ? (
                          <Badge variant="secondary">
                            <Check className="h-3 w-3 me-1" />
                            {t("barcode-manager.printed")}
                          </Badge>
                        ) : (
                          <Badge variant="outline">{t("barcode-manager.notPrinted")}</Badge>
                        )}
                        <span className="text-xs text-muted-foreground">{formatDisplayDate(barcode.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </>
        )}
      </Card>

      {usedBarcodes.length > 0 && (
        <UsedBarcodesCard
          usedBarcodes={usedBarcodes}
          usedMenus={usedMenus}
          visibleUsedBarcodes={visibleUsedBarcodes}
          showMoreUsed={showMoreUsed}
          formatDisplayDate={formatDisplayDate}
        />
      )}
    </div>
  );
}

function renderBarcodeManager(
  fileInputRef: React.RefObject<HTMLInputElement | null>,
  handlePrint: () => void,
  visibleUnusedBarcodes: ReturnType<typeof useBarcodeManagerState>["visibleUnusedBarcodes"],
  pendingMenus: ReturnType<typeof useBarcodeManagerState>["pendingMenus"],
  selectedIds: number[]
) {
  return (
    <PageHeader
      title={barcodeManagerText("barcode-manager.barcodeManager")}
      subtitle="Import, print, and manage barcode labels for bales"
      icon={<Barcode className="h-5 w-5" />}
    >
      <Button variant="outline" onClick={() => fileInputRef.current?.click()} data-testid="button-upload">
        <FileSpreadsheet className="h-4 w-4 me-2" />
        <BarcodeManagerMessage k="barcode-manager.importExcel" />
      </Button>
      <Button onClick={handlePrint} disabled={visibleUnusedBarcodes.length === 0} data-testid="button-print">
        <Printer className="h-4 w-4 me-2" />
        {pendingMenus.active && !selectedIds.length ? (
          <BarcodeManagerMessage k="barcode-manager.printMatching" />
        ) : (
          <BarcodeManagerMessage k="barcode-manager.printLabels" />
        )}{" "}
        {selectedIds.length > 0 ? `(${selectedIds.length})` : ""}
      </Button>
    </PageHeader>
  );
}
