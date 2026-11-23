// Extracted from ./SupplierStatement.tsx
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Building2, Link2, Pencil, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatementResponse, SupplierWithBalance } from "./factorySupplierTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function SupplierStatementSection1({
  statementData,
  setStatementSupplierId,
  statementReturnToParent,
  setStatementReturnToParent,
  subAccountsByParent,
  onRenameSupplier,
  setRenameDraft,
  setShowRename,
  onDeleteSupplier,
  setShowDeleteConfirm,
  isBrokerStatement,
  supplierIncludeOtw,
  setSupplierIncludeOtw,
}: {
  statementData: StatementResponse;
  setStatementSupplierId: (id: number | null) => void;
  statementReturnToParent: boolean;
  setStatementReturnToParent: (val: boolean) => void;
  subAccountsByParent: Record<number, SupplierWithBalance[]>;
  onRenameSupplier: ((id: number, newName: string) => void) | undefined;
  setRenameDraft: Dispatch<SetStateAction<string>>;
  setShowRename: Dispatch<SetStateAction<boolean>>;
  onDeleteSupplier: ((id: number) => void) | undefined;
  setShowDeleteConfirm: Dispatch<SetStateAction<boolean>>;
  isBrokerStatement: boolean;
  supplierIncludeOtw: boolean;
  setSupplierIncludeOtw: (val: boolean) => void;
}) {
  return (
    <PageHeader
      title={<span data-testid="text-statement-supplier-name">{statementData.supplier.name}</span>}
      subtitle="Settlement Statement"
      onBack={() => {
        setStatementSupplierId(null);
        if (statementReturnToParent) {
          setStatementReturnToParent(false);
        }
      }}
      backButtonTestId="button-back-suppliers"
      meta={
        statementData.supplier.parentId ? (
          <Badge variant="outline" className="text-xs">
            <Link2 className="h-3 w-3 mr-1" />
            Linked Supplier
          </Badge>
        ) : statementData?.supplier &&
          !statementData.supplier.parentId &&
          subAccountsByParent[statementData.supplier.id]?.length ? (
          <Badge variant="secondary" className="text-xs">
            <Building2 className="h-3 w-3 mr-1" />
            Broker
          </Badge>
        ) : undefined
      }
    >
      {statementData.supplier.parentId && onRenameSupplier && (
        <Button
          size="icon"
          variant="ghost"
          title="Rename supplier"
          data-testid="button-rename-linked-supplier"
          onClick={() => {
            setRenameDraft(statementData.supplier.name);
            setShowRename(true);
          }}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      )}
      {statementData.supplier.parentId && onDeleteSupplier && (
        <Button
          size="icon"
          variant="ghost"
          title="Delete supplier"
          data-testid="button-delete-linked-supplier"
          onClick={() => setShowDeleteConfirm(true)}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      )}
      {!isBrokerStatement && (
        <label className="flex items-center gap-2 cursor-pointer select-none" data-testid="label-supplier-include-otw">
          <Switch
            checked={supplierIncludeOtw}
            onCheckedChange={setSupplierIncludeOtw}
            data-testid="switch-supplier-include-otw"
          />
          <span className="text-xs font-normal text-muted-foreground">Include OTW containers</span>
        </label>
      )}
    </PageHeader>
  );
}
