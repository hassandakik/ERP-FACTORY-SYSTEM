// Extracted from ./SupplierStatement.tsx
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Building2, Link2, Pencil, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatementResponse, SupplierWithBalance } from "./factorySupplierTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export function SupplierStatementHeader({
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
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <PageHeader
      title={<span data-testid="text-statement-supplier-name">{statementData.supplier.name}</span>}
      subtitle={t("factory-suppliers.settlementStatement")}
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
            <Link2 className="h-3 w-3 me-1" />
            {t("factory-suppliers.linkedSupplier")}
          </Badge>
        ) : statementData?.supplier &&
          !statementData.supplier.parentId &&
          subAccountsByParent[statementData.supplier.id]?.length ? (
          <Badge variant="secondary" className="text-xs">
            <Building2 className="h-3 w-3 me-1" />
            {t("factory-suppliers.broker")}
          </Badge>
        ) : undefined
      }
    >
      {statementData.supplier.parentId && onRenameSupplier && (
        <Button
          size="icon"
          variant="ghost"
          title={t("factory-suppliers.renameSupplier")}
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
        <DeleteSupplier2Button setShowDeleteConfirm={setShowDeleteConfirm} />
      )}
      {!isBrokerStatement && (
        <label className="flex items-center gap-2 cursor-pointer select-none" data-testid="label-supplier-include-otw">
          <Switch
            checked={supplierIncludeOtw}
            onCheckedChange={setSupplierIncludeOtw}
            data-testid="switch-supplier-include-otw"
          />
          <span className="text-xs font-normal text-muted-foreground">
            {t("factory-suppliers.includeOtwContainers")}
          </span>
        </label>
      )}
    </PageHeader>
  );
}

function DeleteSupplier2Button({ setShowDeleteConfirm }: { setShowDeleteConfirm: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <Button
      size="icon"
      variant="ghost"
      title={t("factory-suppliers.deleteSupplier2")}
      data-testid="button-delete-linked-supplier"
      onClick={() => setShowDeleteConfirm(true)}
    >
      <Trash2 className="h-4 w-4 text-destructive" />
    </Button>
  );
}
