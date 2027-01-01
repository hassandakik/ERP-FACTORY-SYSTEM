/** The offload window's container picker, and what a partly received container has left. */
import type { OffloadContainer } from "@/pages/factory/production-raw-stock/offloadDialogTypes";
import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Info, Lock, ChevronsUpDown, Check } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import type { useOffloadFormState } from "./useOffloadFormState";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

const CONTAINER_COMBO = {
  role: "combobox",
  get "aria-label"() {
    return factoryRawText("factory-raw.selectContainer");
  },
} as const;

export function ContainerPicker({
  containers,
  value,
  onSelect,
}: {
  containers: OffloadContainer[];
  value: string;
  onSelect: (id: string) => void;
}) {
  const { t: mt } = useModuleTranslation(factoryRawCatalog);
  const [open, setOpen] = useState(false);
  const selected = containers.find((x) => x.id.toString() === value);
  return (
    <div className="space-y-2">
      <Label>{mt("factory-raw.selectContainer")}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            {...CONTAINER_COMBO}
            aria-expanded={open}
            className="w-full justify-between font-normal"
          >
            {selected ? (
              <KgSection c={selected} />
            ) : (
              <span className="truncate">{mt("factory-raw.selectContainer2")}</span>
            )}
            <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }} align="start">
          <Command>
            <CommandInput placeholder={mt("factory-raw.searchContainerNumberOr")} />
            <CommandList>
              <CommandEmpty>{mt("factory-raw.noContainerFound")}</CommandEmpty>
              <CommandGroup>
                {containers.map((c) => (
                  <CommandItem
                    key={c.id}
                    value={`${c.containerNumber} ${c.supplierName}`}
                    onSelect={() => {
                      onSelect(c.id.toString());
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={`me-2 h-4 w-4 shrink-0 ${value === c.id.toString() ? "opacity-100" : "opacity-0"}`}
                    />
                    <KgSection c={c} />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** What a partly received container has left to receive, at its fixed cost. */
export function SubsequentReceiptBanner({
  info,
  container,
  receiptValue,
}: {
  info: NonNullable<ReturnType<typeof useOffloadFormState>["partialReceiptInfo"]>;
  container: OffloadContainer | undefined;
  receiptValue: number | null;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="rounded-lg border border-brand-soft-border bg-brand-soft p-4 space-y-2">
      <div className="flex items-center gap-2 text-brand-soft-foreground font-semibold text-sm">
        <Info className="h-4 w-4" />
        {mt("factory-raw.subsequentReceiptPartialContai")}
      </div>
      <div className="grid grid-cols-1 gap-2 text-sm text-brand-soft-foreground min-[480px]:grid-cols-3">
        <span>
          {mtNode("factory-raw.declared", {
            strong: <strong>{mtNode("factory-raw.kg10", { declared: formatNumber(info.declared) })}</strong>,
          })}
        </span>
        <span>
          {mtNode("factory-raw.alreadyReceived", {
            strong: (
              <strong>
                {mtNode("factory-raw.kg11", {
                  alreadyReceived: formatNumber(info.alreadyReceived),
                })}
              </strong>
            ),
          })}
        </span>
        <span>
          {mtNode("factory-raw.remaining2", {
            strong: <strong>{mtNode("factory-raw.kg8", { remaining: formatNumber(info.remaining) })}</strong>,
          })}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 text-sm text-brand-soft-foreground min-[480px]:grid-cols-2">
        <span>
          {mtNode("factory-raw.fixedLandedCostKg", {
            value: (
              <strong>
                {container?.fixedCostPerKgUsd
                  ? formatNumber(parseFloat(container.fixedCostPerKgUsd), { maximumFractionDigits: 6 })
                  : "—"}{" "}
                USD/kg
              </strong>
            ),
          })}
        </span>
        <span>
          {mtNode("factory-raw.valueOfThisReceipt", {
            value: <strong>{receiptValue != null ? `${formatNumber(receiptValue)} USD` : "—"}</strong>,
          })}
        </span>
      </div>
      <p className="text-xs text-brand-soft-foreground flex items-center gap-1">
        <Lock className="h-3 w-3" />
        {mt("factory-raw.freightChargesAndCommission")}
      </p>
    </div>
  );
}

function KgSection({ c }: { c: OffloadContainer }) {
  const { tNode: mtNode, t: mt } = useModuleTranslation(factoryRawCatalog);
  return (
    <span className="truncate">
      {mtNode("factory-raw.kg9", {
        containerNumber: c.containerNumber,
        totalKg: c.totalKg,
        supplierName: c.supplierName,
        value: c.status === "PARTIALLY_RECEIVED" ? ` ${mt("factory-raw.partial")}` : "",
      })}
    </span>
  );
}
