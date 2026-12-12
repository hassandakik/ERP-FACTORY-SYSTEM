// Extracted from ./FactorySuppliersDirectoryView.tsx
import {
  ArrowRightLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GitBranch,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type SuppliersModel } from "./FactorySuppliersDirectoryMetric";
import type { SupplierWithBalance } from "@/pages/factory/factory-suppliers/factorySupplierTypes";

export function FactorySuppliersDirectoryActions({
  openSupplier,
  supplier,
  model,
  isBroker,
  nonUsdBalances,
  openFx,
}: {
  openSupplier: () => void;
  supplier: SupplierWithBalance;
  model: { model: SuppliersModel }["model"];
  isBroker: boolean;
  nonUsdBalances: { currencyCode: string; balance: number }[];
  openFx: (currencyCode: string, balance: number) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 self-start lg:self-auto">
      <Button
        variant="outline"
        size="sm"
        className="rounded-lg border-blue-200 bg-blue-50 font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-600/60 dark:bg-blue-600/20 dark:text-blue-100 dark:hover:bg-blue-600/30"
        onClick={openSupplier}
        data-testid={`btn-view-supplier-${supplier.id}`}
      >
        <Eye className="me-1.5 h-4 w-4" aria-hidden="true" />
        View
      </Button>
      {(model.canChangeExistingRecords || model.canCreateSupplier || model.canRecordFxTransfer) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label="Actions"
              variant="ghost"
              size="icon"
              className="rounded-lg"
              data-testid={`btn-menu-supplier-${supplier.id}`}
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {model.canChangeExistingRecords && (
              <DropdownMenuItem
                onClick={() => {
                  model.setEditingSupplier(supplier);
                  model.setFormData({
                    name: supplier.name,
                    contactPerson: supplier.contactPerson || "",
                    phone: supplier.phone || "",
                    email: supplier.email || "",
                    address: supplier.address || "",
                    notes: supplier.notes || "",
                    parentId: supplier.parentId,
                  });
                  model.setFormRole(supplier.parentId ? "linked" : isBroker ? "broker" : "standalone");
                }}
              >
                <Pencil className="h-4 w-4 me-2" />
                Edit
              </DropdownMenuItem>
            )}
            {model.canChangeExistingRecords && !isBroker && !supplier.parentId && (
              <DropdownMenuItem
                onClick={() =>
                  model.wrapAdminAction(
                    () => model.makeBrokerMutation.mutate({ id: supplier.id, isBroker: true }),
                    "Make Broker"
                  )
                }
                data-testid={`btn-make-broker-${supplier.id}`}
              >
                <GitBranch className="h-4 w-4 me-2" />
                Make Broker
              </DropdownMenuItem>
            )}
            {model.canCreateSupplier && isBroker && (
              <DropdownMenuItem
                onClick={() => {
                  model.setCreateSubAccountParentId(supplier.id);
                  model.resetForm(supplier.id);
                  model.setCreateOpen(true);
                }}
                data-testid={`btn-add-linked-${supplier.id}`}
              >
                <Plus className="h-4 w-4 me-2" />
                Add Linked Supplier
              </DropdownMenuItem>
            )}
            {model.canRecordFxTransfer &&
              nonUsdBalances
                .filter((balance) => balance.balance > 0.005)
                .map((balance) => (
                  <DropdownMenuItem
                    key={balance.currencyCode}
                    onClick={() => openFx(balance.currencyCode, balance.balance)}
                  >
                    <ArrowRightLeft className="h-4 w-4 me-2 text-blue-500" />
                    FX Settlement ({balance.currencyCode})
                  </DropdownMenuItem>
                ))}
            {model.canChangeExistingRecords && isBroker && (
              <DropdownMenuItem
                data-testid={`btn-bulk-fx-${supplier.id}`}
                onClick={() => {
                  model.setBulkFxBrokerId(supplier.id);
                  model.setBulkFxBrokerName(supplier.name);
                  model.setBulkFxForm({
                    fromCurrencyCode: nonUsdBalances.length > 0 ? nonUsdBalances[0].currencyCode : "EUR",
                    totalAmount: "",
                    fxRateToUsd: "",
                    date: model.today,
                    notes: "",
                    order: "oldest",
                  });
                  model.setBulkFxPreview(null);
                  model.setBulkFxOpen(true);
                }}
              >
                <Layers className="h-4 w-4 me-2 text-blue-500" />
                Bulk FX Settlement
              </DropdownMenuItem>
            )}
            {model.canChangeExistingRecords && (
              <>
                {supplier.isActive ? (
                  <DropdownMenuItem
                    className="text-destructive"
                    onClick={() =>
                      model.wrapAdminAction(() => model.deactivateMutation.mutate(supplier.id), "Deactivate Supplier")
                    }
                  >
                    <EyeOff className="h-4 w-4 me-2" />
                    Deactivate
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onClick={() =>
                      model.wrapAdminAction(() => model.reactivateMutation.mutate(supplier.id), "Reactivate Supplier")
                    }
                  >
                    <Eye className="h-4 w-4 me-2" />
                    Reactivate
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={() => model.setPendingDelete(() => () => model.permanentDeleteMutation.mutate(supplier.id))}
                >
                  <Trash2 className="h-4 w-4 me-2" />
                  Delete Permanently
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-lg"
        aria-label={`Open ${supplier.name}`}
        onClick={openSupplier}
      >
        <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
      </Button>
    </div>
  );
}
