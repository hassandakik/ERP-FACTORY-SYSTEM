// Extracted from ./WipersReEntry.tsx
import { PageHeader } from "@/components/PageHeader";
import { Printer, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LabelPrintSettings } from "@/components/LabelPrintSettings";
import { formatLabelNum } from "@/lib/labelHtml";
import { WipersReEntryCardSection } from "./WipersReEntryCardSection";
import { WipersReEntryCleanupCard, WipersReEntryEntrySettings } from "./WipersReEntryCleanupCard";
import type { useWipersReEntryState } from "./useWipersReEntryState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { CartItem } from "@/pages/factory/wipersreentry/types";
import type { RefObject } from "react";
import type { CreatedBale } from "@/pages/factory/wipersreentry/types";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function WipersReEntryCreatePanel({
  activeLocations,
  entryDate,
  selectedLocationId,
  setCart,
  setEntryDate,
  setSelectedLocationId,
  workers,
  addToCart,
  assignWorker,
  cart,
  filteredProducts,
  handleKeyDown,
  productsLoading,
  removeItem,
  scanRef,
  searchError,
  searchInput,
  setConfirmOpen,
  setQtyDirect,
  setSearchError,
  setSearchInput,
  setShowDropdown,
  showDropdown,
  toast,
  totalKg,
  totalQty,
  updateQty,
  updateWeight,
  wiperProducts,
  balesLoading,
  cleanupMutation,
  cleanupOpen,
  cleanupSelectedIds,
  cleanupTotalKg,
  currentWipersBales,
  setCleanupOpen,
  setSupervisorPassword,
  setSupervisorUsername,
  supervisorPassword,
  supervisorUsername,
  toggleCleanupSelect,
  toggleSelectAll,
  createdBales,
  handlePrint,
  handlePrintAll,
  exportCsv,
}: {
  activeLocations: ReturnType<typeof useWipersReEntryState>["activeLocations"];
  entryDate: string;
  selectedLocationId: string;
  setCart: Dispatch<SetStateAction<CartItem[]>>;
  setEntryDate: Dispatch<SetStateAction<string>>;
  setSelectedLocationId: Dispatch<SetStateAction<string>>;
  workers: ReturnType<typeof useWipersReEntryState>["workers"];
  addToCart: ReturnType<typeof useWipersReEntryState>["addToCart"];
  assignWorker: (productId: number, workerId: number | null) => void;
  cart: CartItem[];
  filteredProducts: ReturnType<typeof useWipersReEntryState>["filteredProducts"];
  handleKeyDown: (e: React.KeyboardEvent) => void;
  productsLoading: boolean;
  removeItem: (productId: number) => void;
  scanRef: RefObject<HTMLInputElement | null>;
  searchError: string;
  searchInput: string;
  setConfirmOpen: Dispatch<SetStateAction<boolean>>;
  setQtyDirect: (productId: number, val: string) => void;
  setSearchError: Dispatch<SetStateAction<string>>;
  setSearchInput: Dispatch<SetStateAction<string>>;
  setShowDropdown: Dispatch<SetStateAction<boolean>>;
  showDropdown: boolean;
  toast: ReturnType<typeof useWipersReEntryState>["toast"];
  totalKg: number;
  totalQty: number;
  updateQty: (productId: number, delta: number) => void;
  updateWeight: (productId: number, val: string) => void;
  wiperProducts: ReturnType<typeof useWipersReEntryState>["wiperProducts"];
  balesLoading: boolean;
  cleanupMutation: ReturnType<typeof useWipersReEntryState>["cleanupMutation"];
  cleanupOpen: boolean;
  cleanupSelectedIds: Set<number>;
  cleanupTotalKg: number;
  currentWipersBales: ReturnType<typeof useWipersReEntryState>["currentWipersBales"];
  setCleanupOpen: Dispatch<SetStateAction<boolean>>;
  setSupervisorPassword: Dispatch<SetStateAction<string>>;
  setSupervisorUsername: Dispatch<SetStateAction<string>>;
  supervisorPassword: string;
  supervisorUsername: string;
  toggleCleanupSelect: (id: number) => void;
  toggleSelectAll: () => void;
  createdBales: CreatedBale[] | null;
  handlePrint: (format: "A4" | "A5" | "sticker") => Promise<void>;
  handlePrintAll: () => Promise<void>;
  exportCsv: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <PageHeader title={t("factory-raw.wipersReEntryBy")} subtitle={t("factory-raw.createNewWipersGarbage")} />
      </div>

      {/* Controls */}
      <WipersReEntryEntrySettings
        activeLocations={activeLocations}
        entryDate={entryDate}
        selectedLocationId={selectedLocationId}
        setCart={setCart}
        setEntryDate={setEntryDate}
        setSelectedLocationId={setSelectedLocationId}
        workers={workers}
      />

      {/* Cart */}
      <WipersReEntryCardSection
        addToCart={addToCart}
        assignWorker={assignWorker}
        cart={cart}
        entryDate={entryDate}
        filteredProducts={filteredProducts}
        handleKeyDown={handleKeyDown}
        productsLoading={productsLoading}
        removeItem={removeItem}
        scanRef={scanRef}
        searchError={searchError}
        searchInput={searchInput}
        selectedLocationId={selectedLocationId}
        setConfirmOpen={setConfirmOpen}
        setQtyDirect={setQtyDirect}
        setSearchError={setSearchError}
        setSearchInput={setSearchInput}
        setShowDropdown={setShowDropdown}
        showDropdown={showDropdown}
        toast={toast}
        totalKg={totalKg}
        totalQty={totalQty}
        updateQty={updateQty}
        updateWeight={updateWeight}
        wiperProducts={wiperProducts}
        workers={workers}
      />

      {/* Cleanup panel */}
      <WipersReEntryCleanupCard
        balesLoading={balesLoading}
        cleanupMutation={cleanupMutation}
        cleanupOpen={cleanupOpen}
        cleanupSelectedIds={cleanupSelectedIds}
        cleanupTotalKg={cleanupTotalKg}
        currentWipersBales={currentWipersBales}
        setCleanupOpen={setCleanupOpen}
        setSupervisorPassword={setSupervisorPassword}
        setSupervisorUsername={setSupervisorUsername}
        supervisorPassword={supervisorPassword}
        supervisorUsername={supervisorUsername}
        toggleCleanupSelect={toggleCleanupSelect}
        toggleSelectAll={toggleSelectAll}
      />

      {/* Results section */}
      {createdBales && createdBales.length > 0 && (
        <CreatedBalesCard
          createdBales={createdBales}
          entryDate={entryDate}
          handlePrint={handlePrint}
          handlePrintAll={handlePrintAll}
          exportCsv={exportCsv}
        />
      )}
    </div>
  );
}

function CreatedBalesCard({
  createdBales,
  entryDate,
  handlePrint,
  handlePrintAll,
  exportCsv,
}: {
  createdBales: CreatedBale[];
  entryDate: string;
  handlePrint: (format: "A4" | "A5" | "sticker") => Promise<void>;
  handlePrintAll: () => Promise<void>;
  exportCsv: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Card className="border-primary/30">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2 text-primary">
          <Tag className="h-4 w-4" />
          {t("factory-raw.balesCreatedSuccessfully")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-md border px-4 py-3">
            <p className="text-xs text-muted-foreground mb-1">{t("factory-raw.balesCreated")}</p>
            <p className="text-2xl font-bold font-mono" data-testid="text-result-qty">
              {createdBales.length}
            </p>
          </div>
          <div className="rounded-md border px-4 py-3">
            <p className="text-xs text-muted-foreground mb-1">{t("factory-raw.entryDate")}</p>
            <p className="text-lg font-semibold" data-testid="text-result-date">
              {entryDate}
            </p>
          </div>
          <div className="rounded-md border px-4 py-3">
            <p className="text-xs text-muted-foreground mb-1">{t("factory-raw.totalWeight")}</p>
            <p className="text-lg font-bold font-mono" data-testid="text-result-weight">
              {formatLabelNum(createdBales.reduce((s, b) => s + parseFloat(b.weightKg || "0"), 0))}{" "}
              {t("factory-raw.kg2")}
            </p>
          </div>
        </div>

        {/* Print buttons */}
        <CreatedBalesPrintActions handlePrint={handlePrint} handlePrintAll={handlePrintAll} exportCsv={exportCsv} />

        {/* Preview of first few labels */}
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">
            {t("factory-raw.generatedReferences")}
          </p>
          <div className="flex flex-wrap gap-1 max-h-40 overflow-y-auto">
            {createdBales.map((b) => (
              <Badge key={b.id} variant="secondary" className="font-mono text-xs" data-testid={`badge-ref-${b.id}`}>
                {b.referenceNumber}
              </Badge>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function CreatedBalesPrintActions({
  handlePrint,
  handlePrintAll,
  exportCsv,
}: {
  handlePrint: (format: "A4" | "A5" | "sticker") => Promise<void>;
  handlePrintAll: () => Promise<void>;
  exportCsv: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <>
      <LabelPrintSettings />
      <div className="flex flex-wrap gap-2">
        <Button onClick={voidAsync(() => handlePrint("A4"))} variant="outline" data-testid="button-print-a4">
          <Printer className="h-4 w-4 me-2" />
          {t("factory-raw.printA4")}
        </Button>
        <Button onClick={voidAsync(() => handlePrint("sticker"))} variant="outline" data-testid="button-print-sticker">
          <Printer className="h-4 w-4 me-2" />
          {t("factory-raw.printSticker")}
        </Button>
        <Button onClick={voidAsync(() => handlePrint("A5"))} variant="outline" data-testid="button-print-a5">
          <Printer className="h-4 w-4 me-2" />
          {t("factory-raw.printA5")}
        </Button>
        <Button onClick={voidAsync(handlePrintAll)} data-testid="button-print-all">
          <Printer className="h-4 w-4 me-2" />
          {t("factory-raw.printAllFormats")}
        </Button>
        <ExportButton kind="excel" variant="outline" onClick={voidAsync(exportCsv)} data-testid="button-export-csv" />
      </div>
    </>
  );
}
