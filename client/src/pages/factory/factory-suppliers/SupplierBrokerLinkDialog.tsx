import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SupplierWithBalance } from "./factorySupplierTypes";

interface Props {
  supplier: SupplierWithBalance;
  allSuppliers: SupplierWithBalance[];
  onClose: () => void;
  isPending: boolean;
  onConfirm: (parentId: number | null) => void;
}

export function SupplierBrokerLinkDialog({ supplier, allSuppliers, onClose, isPending, onConfirm }: Props) {
  const [destination, setDestination] = useState("");
  const currentBroker = allSuppliers.find((account) => account.id === supplier.parentId);
  const parentIds = new Set(allSuppliers.map((account) => account.parentId));
  const brokers = allSuppliers.filter(
    (account) =>
      account.id !== supplier.id &&
      account.id !== supplier.parentId &&
      account.companyId === supplier.companyId &&
      account.isActive &&
      account.parentId == null &&
      (account.isBroker || parentIds.has(account.id))
  );
  const selectedBroker = brokers.find((account) => String(account.id) === destination);
  const validDestination = destination === "standalone" || !!selectedBroker;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change Broker / Unlink Supplier</DialogTitle>
          <DialogDescription>
            {supplier.name} — <span>Current broker</span>: {currentBroker?.name ?? supplier.parentId}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Label htmlFor="supplier-broker-destination">New broker</Label>
          <Select value={destination} onValueChange={setDestination} disabled={isPending}>
            <SelectTrigger id="supplier-broker-destination" data-testid="select-supplier-broker-destination">
              <SelectValue placeholder="Choose a destination" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="standalone">Unlink — standalone supplier</SelectItem>
              {brokers.map((broker) => (
                <SelectItem key={broker.id} value={String(broker.id)}>
                  {broker.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">
            No supplier, container, payment, voucher or FX transfer will be deleted or rewritten. Existing broker
            statement and settlement balances may be regrouped, including historical reports that use the current
            supplier link. Review the old and new broker balances before confirming.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            disabled={!validDestination || isPending}
            onClick={() => {
              if (destination === "standalone") onConfirm(null);
              else if (selectedBroker) onConfirm(selectedBroker.id);
            }}
            data-testid="button-confirm-supplier-broker-link"
          >
            {isPending ? "Saving..." : destination === "standalone" ? "Confirm Unlink" : "Confirm Move"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
