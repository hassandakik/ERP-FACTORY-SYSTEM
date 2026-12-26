// Extracted from ./SupplierStatement.tsx
import { ChevronDown, FileText, Mail, MapPin, Phone, Users } from "lucide-react";
import { StatementResponse } from "./factorySupplierTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export function SupplierStatementDetailsCard({
  toggleStmtSection,
  collapsedStmtSections,
  statementData,
}: {
  toggleStmtSection: (key: string) => void;
  collapsedStmtSections: Set<string>;
  statementData: StatementResponse;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="rounded-xl border overflow-hidden">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 px-4 py-3 border-b bg-muted/20 text-start cursor-pointer hover-elevate"
        onClick={() => toggleStmtSection("supplierDetails")}
        aria-expanded={!collapsedStmtSections.has("supplierDetails")}
      >
        <span className="text-sm font-semibold">{t("factory-suppliers.supplierDetails")}</span>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform ${collapsedStmtSections.has("supplierDetails") ? "" : "rotate-180"}`}
        />
      </button>
      {!collapsedStmtSections.has("supplierDetails") && (
        <div className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            {statementData.supplier.contactPerson && (
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{statementData.supplier.contactPerson}</span>
              </div>
            )}
            {statementData.supplier.phone && (
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{statementData.supplier.phone}</span>
              </div>
            )}
            {statementData.supplier.email && (
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{statementData.supplier.email}</span>
              </div>
            )}
            {statementData.supplier.address && (
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{statementData.supplier.address}</span>
              </div>
            )}
            {statementData.supplier.notes && (
              <div className="flex items-start gap-2 sm:col-span-2">
                <FileText className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                <span className="text-muted-foreground">{statementData.supplier.notes}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
