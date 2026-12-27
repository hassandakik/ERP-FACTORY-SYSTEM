// Extracted from ./CreateMixBatchDialog.tsx to keep that module under the source-size cap.
import { formatNumber, formatQuantity } from "@/lib/format";
import { Check, ChevronsUpDown, Layers, Package, Plus } from "lucide-react";
import { type SetStateAction, type Dispatch, useState } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getSupplierRate, type SupplierRawStock } from "./CreateMixBatchDialogTypes";
import { useCreateMixBatchDialogState } from "./useCreateMixBatchDialogState";
import { ViewUsd } from "@/components/ViewUsd";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog, mixbatchesText, MixbatchesMessage } from "@/i18n/catalog/mixbatches";

function hasSupplierId(stock: SupplierRawStock): stock is SupplierRawStock & { supplierId: number } {
  return stock.supplierId !== null;
}

export function CreateMixBatchDialogSection({
  addSourceType,
  availableBatchesForSource,
  availableSuppliers,
  handleAddSource,
  handleSourceIdChange,
  selectedSourceId,
  setAddSourceType,
  setSelectedSourceId,
  setWeightInput,
  weightInput,
}: Pick<
  ReturnType<typeof useCreateMixBatchDialogState>,
  | "addSourceType"
  | "availableBatchesForSource"
  | "availableSuppliers"
  | "handleAddSource"
  | "handleSourceIdChange"
  | "selectedSourceId"
  | "setAddSourceType"
  | "setSelectedSourceId"
  | "setWeightInput"
  | "weightInput"
>) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const stockedSuppliers =
    availableSuppliers?.filter(hasSupplierId).filter((stock) => parseFloat(stock.remainingKg) > 0) ?? [];
  const selectedSupplier = stockedSuppliers.find((stock) => stock.supplierId.toString() === selectedSourceId);
  return (
    <div className="space-y-4">
      <h3 className="font-medium">{t("mixbatches.addSources")}</h3>

      <div className="flex gap-2 flex-wrap">
        <Button
          type="button"
          variant={addSourceType === "supplier" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setAddSourceType("supplier");
            setSelectedSourceId("");
            setWeightInput("");
          }}
          data-testid="button-source-type-supplier"
        >
          <Package className="h-3 w-3 me-1" />
          {t("mixbatches.supplierStock")}
        </Button>
        <Button
          type="button"
          variant={addSourceType === "batch" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setAddSourceType("batch");
            setSelectedSourceId("");
            setWeightInput("");
          }}
          data-testid="button-source-type-batch"
        >
          <Layers className="h-3 w-3 me-1" />
          {t("mixbatches.existingBatch")}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3">
        {addSourceType === "supplier" ? (
          renderSupplierSource({
            supplierOpen,
            setSupplierOpen,
            selectedSupplier,
            stockedSuppliers,
            handleSourceIdChange,
            selectedSourceId,
          })
        ) : (
          <Select value={selectedSourceId} onValueChange={handleSourceIdChange}>
            <SelectTrigger aria-label={t("mixbatches.existingBatch")} data-testid="select-batch-source">
              <SelectValue placeholder={t("mixbatches.selectBatch")} />
            </SelectTrigger>
            <ExistingBatchSourceOptions availableBatchesForSource={availableBatchesForSource} />
          </Select>
        )}

        <NumericInput
          placeholder={t("mixbatches.weightKg")}
          value={weightInput}
          onChange={(e) => setWeightInput(e.target.value)}
          step="0.001"
          data-testid="input-source-weight"
        />

        <Button
          type="button"
          onClick={handleAddSource}
          disabled={
            !selectedSourceId ||
            !weightInput ||
            selectedSourceId === "__none__" ||
            (addSourceType === "supplier" && !selectedSupplier)
          }
          data-testid="button-add-source"
        >
          <Plus className="h-4 w-4 me-2" />
          {t("mixbatches.add")}
        </Button>
      </div>
    </div>
  );
}

function renderSupplierSource({
  supplierOpen,
  setSupplierOpen,
  selectedSupplier,
  stockedSuppliers,
  handleSourceIdChange,
  selectedSourceId,
}: SupplierSourceProps) {
  return (
    <Popover open={supplierOpen} onOpenChange={setSupplierOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-label={mixbatchesText("mixbatches.supplierSource")}
          aria-expanded={supplierOpen}
          className="w-full min-w-0 justify-between"
          data-testid="select-supplier-source"
        >
          <span className="truncate">
            {selectedSupplier ? (
              <>
                <MixbatchesMessage
                  k="mixbatches.kg3"
                  params={{
                    supplierName: selectedSupplier.supplierName,
                    remainingKg: formatQuantity(parseFloat(selectedSupplier.remainingKg), 3),
                  }}
                />{" "}
                <ViewUsd value={getSupplierRate(selectedSupplier)} precision={4} />
                /kg)
              </>
            ) : (
              <MixbatchesMessage k="mixbatches.selectSupplier" />
            )}
          </span>
          <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <Command>
          <CommandInput
            placeholder={mixbatchesText("mixbatches.searchSuppliers")}
            aria-label={mixbatchesText("mixbatches.searchSuppliers2")}
          />
          <CommandList>
            <CommandEmpty>
              {stockedSuppliers.length === 0 ? (
                <MixbatchesMessage k="mixbatches.noSupplierStockAvailable" />
              ) : (
                <MixbatchesMessage k="mixbatches.noMatchingSuppliers" />
              )}
            </CommandEmpty>
            <CommandGroup>
              {stockedSuppliers.map((stock) => (
                <SupplierStockOption
                  key={stock.supplierId}
                  stock={stock}
                  handleSourceIdChange={handleSourceIdChange}
                  setSupplierOpen={setSupplierOpen}
                  selectedSourceId={selectedSourceId}
                />
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

type SupplierSourceProps = {
  supplierOpen: boolean;
  setSupplierOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedSupplier: (SupplierRawStock & { supplierId: number }) | undefined;
  stockedSuppliers: (SupplierRawStock & { supplierId: number })[];
  handleSourceIdChange: (id: string) => void;
  selectedSourceId: string;
};

function SupplierStockOption({
  stock,
  handleSourceIdChange,
  setSupplierOpen,
  selectedSourceId,
}: {
  stock: SupplierRawStock & { supplierId: number };
  handleSourceIdChange: (id: string) => void;
  setSupplierOpen: Dispatch<SetStateAction<boolean>>;
  selectedSourceId: string;
}) {
  return (
    <CommandItem
      value={stock.supplierId.toString()}
      keywords={[stock.supplierName]}
      onSelect={() => {
        handleSourceIdChange(stock.supplierId.toString());
        setSupplierOpen(false);
      }}
    >
      <Check
        className={`me-2 h-4 w-4 shrink-0 ${stock.supplierId.toString() === selectedSourceId ? "opacity-100" : "opacity-0"}`}
      />
      <span className="min-w-0">
        <MixbatchesMessage
          k="mixbatches.kg3"
          params={{
            supplierName: stock.supplierName,
            remainingKg: formatQuantity(parseFloat(stock.remainingKg), 3),
          }}
        />{" "}
        <ViewUsd value={getSupplierRate(stock)} precision={4} />
        /kg)
      </span>
    </CommandItem>
  );
}

function ExistingBatchSourceOptions({
  availableBatchesForSource,
}: {
  availableBatchesForSource: ReturnType<typeof useCreateMixBatchDialogState>["availableBatchesForSource"];
}) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <SelectContent>
      {availableBatchesForSource?.map((batch) => {
        const remaining = parseFloat(batch.totalWeightKg) - parseFloat(batch.usedKg);
        return (
          <SelectItem key={batch.id} value={batch.id.toString()}>
            {tNode("mixbatches.kg2", {
              name: batch.name || batch.batchCode,
              remaining: formatNumber(remaining),
            })}{" "}
            <ViewUsd value={parseFloat(batch.costPerKg)} precision={4} />
            /kg)
          </SelectItem>
        );
      })}
      {(!availableBatchesForSource || availableBatchesForSource.length === 0) && (
        <SelectItem value="__none__" disabled>
          {t("mixbatches.noActiveBatchesAvailable")}
        </SelectItem>
      )}
    </SelectContent>
  );
}
