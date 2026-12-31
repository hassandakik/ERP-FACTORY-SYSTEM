import { Edit, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";
import { CompanyRulesDialog } from "./CompanyRulesDialog";
import type { Company } from "@shared/schema";

export function CompanyDirectoryRow({
  company,
  parent,
  typeLabel,
  onEdit,
  onDelete,
}: {
  company: Company;
  parent?: Company;
  typeLabel: string;
  onEdit: (company: Company) => void;
  onDelete: (company: Company) => void;
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div
      className="grid items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/25 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
      data-testid={`card-company-${company.id}`}
    >
      <div className="min-w-0 space-y-1">
        <p className="break-words font-semibold leading-tight" data-testid={`text-company-name-${company.id}`}>
          {company.name}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="rounded border bg-muted/30 px-1.5 py-0.5 font-mono">{company.code}</span>
          <span className="sr-only" data-testid={`text-company-type-${company.id}`}>
            {typeLabel}
          </span>
          <span className="inline-flex items-center gap-1.5" data-testid={`text-company-status-${company.id}`}>
            <span
              className={`h-2 w-2 rounded-full ${company.active ? "bg-success-soft-foreground" : "bg-muted-foreground"}`}
              aria-hidden="true"
            />
            {t(company.active ? "settings-system.active" : "settings-system.inactive2")}
          </span>
        </div>
      </div>
      <CompanyDetails company={company} parent={parent} />
      <div className="flex flex-wrap gap-2 lg:justify-end">
        <Button
          size="sm"
          variant="outline"
          onClick={() => onEdit(company)}
          data-testid={`button-edit-company-${company.id}`}
        >
          <Edit className="h-4 w-4" aria-hidden="true" />
          {t("settings-system.editCompany2")}
        </Button>
        {company.active && <CompanyRulesDialog company={company} />}
        {!company.active && (
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={() => onDelete(company)}
            data-testid={`button-delete-company-${company.id}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t("settings-system.deleteCompany")}
          </Button>
        )}
      </div>
    </div>
  );
}

function CompanyDetails({ company, parent }: { company: Company; parent?: Company }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
      <p className="font-medium text-foreground">
        {company.baseCurrency || "USD"}
        {company.displayCurrency && company.displayCurrency !== "none" ? ` · ${company.displayCurrency}` : ""}
      </p>
      {company.companyType !== "properties" && (
        <p className="break-words" data-testid={`text-company-parent-${company.id}`}>
          {t("settings-system.parent", {
            value: parent ? `${parent.name} (${parent.code})` : t("settings-system.standaloneNoParent"),
          })}
        </p>
      )}
    </div>
  );
}
