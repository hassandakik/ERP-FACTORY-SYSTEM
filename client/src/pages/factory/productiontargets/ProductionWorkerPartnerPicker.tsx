import { Loader2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type {
  useProductionWorkerLinkControlState,
  ProductionWorkerLinkControlProps,
} from "./useProductionWorkerLinkControlState";

type PickerState = Pick<
  ReturnType<typeof useProductionWorkerLinkControlState>,
  | "tr"
  | "setSelectedPartnerIds"
  | "selectedPartnerIds"
  | "partnerSelectValue"
  | "setPartnerSelectValue"
  | "remainingSlots"
  | "partnerOptions"
  | "resetSelection"
  | "linkMutation"
  | "busy"
>;

export function SelectedPartners({
  row,
  disabled,
  state,
}: {
  row: ProductionWorkerLinkControlProps["row"];
  disabled: boolean;
  state: Pick<
    ReturnType<typeof useProductionWorkerLinkControlState>,
    "tr" | "selectedPartners" | "setSelectedPartnerIds" | "busy"
  >;
}) {
  const { tr, selectedPartners, setSelectedPartnerIds, busy } = state;
  return (
    <div className="flex flex-wrap gap-1" data-testid={`selected-link-partners-${row.personId}`}>
      {selectedPartners.map((partner) => (
        <Badge key={partner.personId} variant="secondary" className="gap-1 pe-1 text-[11px] font-normal">
          <span dir="auto">{partner.name}</span>
          <button
            type="button"
            className="rounded-xs p-0.5 hover:bg-muted"
            disabled={disabled || busy}
            onClick={() =>
              setSelectedPartnerIds((current) => current.filter((workerId) => workerId !== partner.personId))
            }
            aria-label={`${tr("unlink")} ${partner.name}`}
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      ))}
    </div>
  );
}

export function PartnerPicker({
  row,
  disabled,
  state,
}: {
  row: ProductionWorkerLinkControlProps["row"];
  disabled: boolean;
  state: PickerState;
}) {
  const {
    tr,
    setSelectedPartnerIds,
    selectedPartnerIds,
    partnerSelectValue,
    setPartnerSelectValue,
    remainingSlots,
    partnerOptions,
    resetSelection,
    linkMutation,
    busy,
  } = state;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Select
        value={partnerSelectValue}
        onValueChange={(value) => {
          const partnerId = Number(value);
          if (!Number.isInteger(partnerId) || selectedPartnerIds.includes(partnerId)) return;
          setSelectedPartnerIds((current) => [...current, partnerId].slice(0, remainingSlots));
          setPartnerSelectValue("");
        }}
      >
        <SelectTrigger
          className="h-7 min-w-[150px] text-xs"
          disabled={disabled || busy || selectedPartnerIds.length >= remainingSlots || partnerOptions.length === 0}
          data-testid={`select-link-partner-${row.personId}`}
        >
          <SelectValue placeholder={tr("chooseWorker")} />
        </SelectTrigger>
        <SelectContent>
          {partnerOptions.map((candidate) => (
            <SelectItem key={candidate.personId} value={String(candidate.personId)}>
              <span dir="auto">{candidate.name}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        size="sm"
        className="h-7 px-2 text-xs"
        disabled={disabled || busy || selectedPartnerIds.length === 0}
        onClick={() => linkMutation.mutate(selectedPartnerIds)}
        data-testid={`button-save-worker-links-${row.personId}`}
      >
        {linkMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : tr("link")}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        disabled={disabled || busy}
        onClick={resetSelection}
      >
        {tr("cancel")}
      </Button>
    </div>
  );
}
