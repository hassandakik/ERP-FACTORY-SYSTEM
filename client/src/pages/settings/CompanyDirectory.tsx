import { useState } from "react";
import { Building2, Factory, Handshake, ShoppingBag, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog, type SettingsSystemMessageKey } from "@/i18n/catalog/settings-system";
import type { useCompaniesTabModel } from "./useCompaniesTabModel";
import { CompanyDirectoryRow } from "./CompanyDirectoryRow";

const GROUPS = [
  { key: "erp", icon: Building2, labelKey: null, accent: "text-primary bg-primary/10" },
  {
    key: "factory",
    icon: Factory,
    labelKey: "settings-system.factory",
    accent: "text-warning-soft-foreground bg-warning-soft",
  },
  { key: "retail", icon: ShoppingBag, labelKey: "settings-system.retail", accent: "text-primary bg-primary/10" },
  {
    key: "properties",
    icon: Warehouse,
    labelKey: "settings-system.properties",
    accent: "text-success-soft-foreground bg-success-soft",
  },
  {
    key: "supplier_partner",
    icon: Handshake,
    labelKey: "settings-system.supplierPartner",
    accent: "text-destructive-soft-foreground bg-destructive-soft",
  },
] as const;

type CompanyGroup = (typeof GROUPS)[number]["key"];
type Company = ReturnType<typeof useCompaniesTabModel>["companies"][number];
type DirectoryModel = Pick<
  ReturnType<typeof useCompaniesTabModel>,
  | "companies"
  | "companySearch"
  | "setCompanySearch"
  | "showInactive"
  | "setShowInactive"
  | "handleEditCompany"
  | "setCompanyToDelete"
  | "setDeleteConfirmationCode"
  | "setForceDeleteWithHistory"
>;

function groupKey(company: Company): CompanyGroup {
  if (company.companyType === "factory_v2") return "factory";
  return GROUPS.find((group) => group.key === company.companyType)?.key ?? "erp";
}

function matchesSearch(company: Company, query: string) {
  return !query || company.name.toLowerCase().includes(query) || company.code.toLowerCase().includes(query);
}

type TypeSelection = CompanyGroup | "all";
type GroupLabel = (key: SettingsSystemMessageKey) => string;

function buildCompanyGroups(companies: Company[], query: string, t: GroupLabel) {
  return GROUPS.map((group) => {
    const members = companies.filter((company) => groupKey(company) === group.key);
    return {
      ...group,
      label: group.labelKey ? t(group.labelKey) : "ERP",
      count: members.length,
      matches: members.filter((company) => matchesSearch(company, query)).sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
}

type DirectoryGroup = ReturnType<typeof buildCompanyGroups>[number];

function CompanyTypeFilters({
  groups,
  selectedType,
  onSelect,
  total,
}: {
  groups: DirectoryGroup[];
  selectedType: TypeSelection;
  onSelect: (type: TypeSelection) => void;
  total: number;
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div
      className="flex flex-wrap items-center gap-2 border-t pt-3"
      role="group"
      aria-label={t("settings-system.filterByCompanyType")}
    >
      <Button
        size="sm"
        variant={selectedType === "all" ? "secondary" : "ghost"}
        aria-pressed={selectedType === "all"}
        onClick={() => onSelect("all")}
        data-testid="filter-company-type-all"
      >
        {t("settings-system.allCompanyTypes")}{" "}
        <span className="text-xs tabular-nums text-muted-foreground">{total}</span>
      </Button>
      {groups.map((group) => (
        <Button
          key={group.key}
          size="sm"
          variant={selectedType === group.key ? "secondary" : "ghost"}
          aria-pressed={selectedType === group.key}
          onClick={() => onSelect(group.key)}
          data-testid={`filter-company-type-${group.key}`}
        >
          <group.icon className="h-4 w-4" aria-hidden="true" />
          {group.label} <span className="text-xs tabular-nums text-muted-foreground">{group.count}</span>
        </Button>
      ))}
    </div>
  );
}

function CompanyStatusFilters({ model, onChange }: { model: DirectoryModel; onChange: (inactive: boolean) => void }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const { companies, showInactive, companySearch, setCompanySearch } = model;
  const activeCount = companies.filter((company) => company.active).length;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <SearchField
        placeholder={t("settings-system.searchCompanies")}
        value={companySearch}
        onValueChange={setCompanySearch}
        wrapperClassName="sm:max-w-sm"
        data-testid="input-company-search"
      />
      <div
        className="inline-flex self-start rounded-lg bg-muted p-1"
        role="group"
        aria-label={t("settings-system.companyStatus")}
      >
        <Button
          size="sm"
          variant={showInactive ? "ghost" : "outline"}
          className={!showInactive ? "bg-background shadow-sm" : ""}
          aria-pressed={!showInactive}
          onClick={() => onChange(false)}
          data-testid="button-show-active-companies"
        >
          <span className="h-2 w-2 rounded-full bg-success-soft-foreground" aria-hidden="true" />
          {t("settings-system.active")} <span className="tabular-nums text-muted-foreground">{activeCount}</span>
        </Button>
        <Button
          size="sm"
          variant={showInactive ? "outline" : "ghost"}
          className={showInactive ? "bg-background shadow-sm" : ""}
          aria-pressed={showInactive}
          onClick={() => onChange(true)}
          data-testid="button-show-inactive-companies"
        >
          {t("settings-system.inactive2")}{" "}
          <span className="tabular-nums text-muted-foreground">{companies.length - activeCount}</span>
        </Button>
      </div>
    </div>
  );
}

function CompanyGroupSection({
  group,
  companies,
  onEdit,
  onDelete,
}: {
  group: DirectoryGroup;
  companies: Company[];
  onEdit: (company: Company) => void;
  onDelete: (company: Company) => void;
}) {
  return (
    <section
      aria-labelledby={`company-group-title-${group.key}`}
      className="overflow-hidden rounded-xl border bg-card"
      data-testid={`company-group-${group.key}`}
    >
      <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-3">
        <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${group.accent}`}>
          <group.icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 id={`company-group-title-${group.key}`} className="text-base font-semibold">
          {group.label}
        </h3>
        <span className="rounded-full border bg-background px-2.5 py-0.5 text-xs tabular-nums text-muted-foreground">
          {group.matches.length}
        </span>
      </div>
      <div className="divide-y">
        {group.matches.map((company) => (
          <CompanyDirectoryRow
            key={company.id}
            company={company}
            parent={companies.find((candidate) => Number(candidate.id) === Number(company.parentCompanyId))}
            typeLabel={group.label}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </div>
    </section>
  );
}

export function CompanyDirectory({ model }: { model: DirectoryModel }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const [selectedType, setSelectedType] = useState<TypeSelection>("all");
  const { companies, showInactive, companySearch, setShowInactive } = model;
  const statusCompanies = companies.filter((company) => (showInactive ? !company.active : company.active));
  const groups = buildCompanyGroups(statusCompanies, companySearch.trim().toLowerCase(), t);
  const visible = groups.filter(
    (group) => (selectedType === "all" || selectedType === group.key) && group.matches.length > 0
  );
  const changeStatus = (inactive: boolean) => {
    setShowInactive(inactive);
    setSelectedType("all");
  };
  const removeCompany = (company: Company) => {
    model.setCompanyToDelete(company);
    model.setDeleteConfirmationCode("");
    model.setForceDeleteWithHistory(false);
  };
  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
        <CompanyStatusFilters model={model} onChange={changeStatus} />
        <CompanyTypeFilters
          groups={groups}
          selectedType={selectedType}
          onSelect={setSelectedType}
          total={statusCompanies.length}
        />
      </div>
      {visible.length === 0 && (
        <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground" role="status">
          {t(showInactive ? "settings-system.noInactiveCompaniesMatch" : "settings-system.noActiveCompaniesMatch")}
        </div>
      )}
      {visible.map((group) => (
        <CompanyGroupSection
          key={group.key}
          group={group}
          companies={companies}
          onEdit={model.handleEditCompany}
          onDelete={removeCompany}
        />
      ))}
    </div>
  );
}
