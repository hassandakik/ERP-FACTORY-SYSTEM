// Extracted from ./CreateMixBatchDialog.tsx to keep that module under the source-size cap.
import { formatNumber } from "@/lib/formatNumber";
import { Check, ChevronsUpDown, Layers, Package, Plus } from "lucide-react";
import { useState } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getSupplierRate, type SupplierRawStock } from "./CreateMixBatchDialogTypes";
import { useCreateMixBatchDialogState } from "./useCreateMixBatchDialogState";
import { ViewUsd } from "@/components/ViewUsd";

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
  const [supplierOpen, setSupplierOpen] = useState(false);
  const stockedSuppliers =
    availableSuppliers?.filter(hasSupplierId).filter((stock) => parseFloat(stock.remainingKg) > 0) ?? [];
  const selectedSupplier = stockedSuppliers.find((stock) => stock.supplierId.toString() === selectedSourceId);
  return (
    <div className="space-y-4">
      <h3 className="font-medium">Add Sources</h3>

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
          Supplier Stock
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
          Existing Batch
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
            <SelectTrigger aria-label="Existing Batch" data-testid="select-batch-source">
              <SelectValue placeholder="Select batch" />
            </SelectTrigger>
            <SelectContent>
              {availableBatchesForSource?.map((batch) => {
                const remaining = parseFloat(batch.totalWeightKg) - parseFloat(batch.usedKg);
                return (
                  <SelectItem key={batch.id} value={batch.id.toString()}>
                    {batch.name || batch.batchCode} ({formatNumber(remaining)} kg @{" "}
                    <ViewUsd value={parseFloat(batch.costPerKg)} precision={4} />
                    /kg)
                  </SelectItem>
                );
              })}
              {(!availableBatchesForSource || availableBatchesForSource.length === 0) && (
                <SelectItem value="__none__" disabled>
                  No active batches available
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        )}

        <NumericInput
          placeholder="Weight (kg)"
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
          Add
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
          aria-label="Supplier source"
          aria-expanded={supplierOpen}
          className="w-full min-w-0 justify-between"
          data-testid="select-supplier-source"
        >
          <span className="truncate">
            {selectedSupplier ? (
              <>
                {selectedSupplier.supplierName} ({formatNumber(parseFloat(selectedSupplier.remainingKg), 3)} kg @{" "}
                <ViewUsd value={getSupplierRate(selectedSupplier)} precision={4} />
                /kg)
              </>
            ) : (
              "Select supplier"
            )}
          </span>
          <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <Command>
          <CommandInput placeholder="Search suppliers..." aria-label="Search suppliers" />
          <CommandList>
            <CommandEmpty>
              {stockedSuppliers.length === 0 ? "No supplier stock available" : "No matching suppliers"}
            </CommandEmpty>
            <CommandGroup>
              {stockedSuppliers.map((stock) => (
                <CommandItem
                  key={stock.supplierId}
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
                    {stock.supplierName} ({formatNumber(parseFloat(stock.remainingKg), 3)} kg @{" "}
                    <ViewUsd value={getSupplierRate(stock)} precision={4} />
                    /kg)
                  </span>
                </CommandItem>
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
