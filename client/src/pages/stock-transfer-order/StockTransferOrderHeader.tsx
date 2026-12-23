import { useState } from "react";
import { format } from "date-fns";
import { CalendarIcon, ChevronDown, FileDown, List, Settings2, MessageCircle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { useStockTransferOrderModel } from "./useStockTransferOrderModel";
import { SendStockTransferWhatsAppDialog } from "./SendStockTransferWhatsAppDialog";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";

type Model = ReturnType<typeof useStockTransferOrderModel>;

interface StockTransferOrderHeaderProps {
  model: Model;
  onSwitchToNormalView?: () => void;
}

function SourceLocationOption({
  location,
  checked,
  onToggle,
}: {
  location: Model["locations"][number];
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className="flex items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
      {...activationProps(onToggle, { role: null })}
      data-testid={`location-checkbox-${location.id}`}
    >
      <Checkbox
        aria-label={location.name}
        checked={checked}
        // The row toggles on click too; stop the checkbox's click from toggling it back.
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={onToggle}
      />
      <div className="flex-1">
        <p className="text-sm font-medium">{location.name}</p>
        <p className="text-xs text-muted-foreground">{location.code}</p>
      </div>
    </div>
  );
}

/** A posted or reversed charged order can no longer be switched back to a draft. */
function chargeLifecycleLocksOptional(status: string | null | undefined) {
  return status === "posted" || status === "reversed";
}

function StockTransferExportMenu({ model, onSendWhatsApp }: { model: Model; onSendWhatsApp: () => void }) {
  const { orderItems, handleExportOrder } = model;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" data-testid="button-export-order">
          <FileDown className="h-4 w-4 me-1" />
          Export
          <ChevronDown className="h-4 w-4 ms-1" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          disabled={orderItems.length === 0}
          onClick={voidAsync(() => handleExportOrder(false))}
          data-testid="export-order-no-cost"
        >
          Export without Cost
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={model.pendingCharges}
          onClick={onSendWhatsApp}
          data-testid="send-export-no-cost-whatsapp"
        >
          <MessageCircle className="me-2 h-4 w-4" /> Send to WhatsApp (without Cost)
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={model.pendingCharges || orderItems.length === 0}
          onClick={voidAsync(() => handleExportOrder(true))}
          data-testid="export-order-with-cost"
        >
          Export with Cost
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StockTransferOrderTitle({
  model,
  onSwitchToNormalView,
  onSendWhatsApp,
}: StockTransferOrderHeaderProps & { onSendWhatsApp: () => void }) {
  const { editVoucherId, navigate } = model;
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const openNormalView = () => {
    if (onSwitchToNormalView) {
      onSwitchToNormalView();
      return;
    }
    navigate(`/vouchers?edit=${editVoucherId}&tab=transfer`);
  };
  const title = editVoucherId ? "Edit Stock Transfer Order" : "Stock Transfer Order";
  const actions = (
    <>
      {editVoucherId && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => (model.pendingCharges ? setConfirmSwitch(true) : openNormalView())}
          data-testid="button-switch-to-normal-view"
        >
          <List className="h-4 w-4 me-2" />
          Normal View
        </Button>
      )}

      <Dialog open={confirmSwitch} onOpenChange={setConfirmSwitch}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open Normal View?</DialogTitle>
          </DialogHeader>
          <p>Normal View opens the saved transfer. Unsaved changes to items or charges may be lost.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmSwitch(false)}>
              Cancel
            </Button>
            <Button onClick={openNormalView}>Open Normal View</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <StockTransferExportMenu model={model} onSendWhatsApp={onSendWhatsApp} />
    </>
  );
  // Inside the Vouchers page (onSwitchToNormalView) the page already has its header; the
  // order view gets a section heading instead of a second page header.
  return onSwitchToNormalView ? (
    <div
      className="flex flex-wrap items-center justify-between gap-2"
      data-testid="stock-transfer-order-section-header"
    >
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  ) : (
    <PageHeader
      title={title}
      subtitle={
        editVoucherId
          ? "Edit and update this stock transfer using the order view"
          : "Build orders by selecting items from multiple source locations"
      }
    >
      {actions}
    </PageHeader>
  );
}

export function StockTransferOrderHeader({ model, onSwitchToNormalView }: StockTransferOrderHeaderProps) {
  const [sendWhatsAppOpen, setSendWhatsAppOpen] = useState(false);
  const {
    destinationLocationId,
    setDestinationLocationId,
    availableDestinations,
    locationDialogOpen,
    setLocationDialogOpen,
    selectedLocations,
    locations,
    toggleLocation,
    selectedLocationIds,
    transferDate,
    setTransferDate,
    isOptional,
    setIsOptional,
  } = model;

  return (
    <div className="space-y-3">
      <StockTransferOrderTitle
        model={model}
        onSwitchToNormalView={onSwitchToNormalView}
        onSendWhatsApp={() => setSendWhatsAppOpen(true)}
      />

      <SendStockTransferWhatsAppDialog model={model} open={sendWhatsAppOpen} onOpenChange={setSendWhatsAppOpen} />

      <div
        className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center"
        data-testid="stock-transfer-order-settings"
      >
        <div className="flex min-w-0 items-center gap-2 min-[420px]:col-span-2 sm:col-span-1">
          <Label htmlFor="sto-destination" className="text-sm whitespace-nowrap">
            Destination:
          </Label>
          <Select
            value={destinationLocationId?.toString() || ""}
            onValueChange={(value) => setDestinationLocationId(parseInt(value))}
          >
            <SelectTrigger id="sto-destination" className="w-full sm:w-[200px]" data-testid="select-destination">
              <SelectValue placeholder="Choose destination" />
            </SelectTrigger>
            <SelectContent>
              {availableDestinations.map((location) => (
                <SelectItem
                  key={location.id}
                  value={location.id.toString()}
                  data-testid={`select-destination-option-${location.id}`}
                >
                  {location.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Dialog open={locationDialogOpen} onOpenChange={setLocationDialogOpen}>
          <Button variant="outline" onClick={() => setLocationDialogOpen(true)} data-testid="button-select-sources">
            <Settings2 className="h-4 w-4 me-2" />
            Source Locations ({selectedLocations.length})
          </Button>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Select Source Locations</DialogTitle>
            </DialogHeader>
            <div className="space-y-2 max-h-[400px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
              {locations.map((location) => (
                <SourceLocationOption
                  key={location.id}
                  location={location}
                  checked={selectedLocationIds.includes(location.id)}
                  onToggle={voidAsync(() => toggleLocation(location.id))}
                />
              ))}
            </div>
            <DialogFooter>
              <Button onClick={() => setLocationDialogOpen(false)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                "w-full sm:w-[140px] justify-start text-start font-normal",
                !transferDate && "text-muted-foreground"
              )}
              data-testid="button-select-date"
            >
              <CalendarIcon className="me-2 h-4 w-4" />
              {transferDate ? format(transferDate, "MMM dd, yyyy") : "Pick date"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="end">
            <Calendar
              mode="single"
              selected={transferDate}
              onSelect={(date) => date && setTransferDate(date)}
              initialFocus
            />
          </PopoverContent>
        </Popover>

        <div className="flex items-center gap-2">
          <Switch
            id="optional-mode"
            checked={isOptional}
            onCheckedChange={setIsOptional}
            disabled={chargeLifecycleLocksOptional(model.existingTransfer?.chargeLifecycleStatus)}
            data-testid="switch-optional"
          />
          <Label htmlFor="optional-mode" className="text-sm cursor-pointer">
            Optional
          </Label>
        </div>
      </div>
    </div>
  );
}
