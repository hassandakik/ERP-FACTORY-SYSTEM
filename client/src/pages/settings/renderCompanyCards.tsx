// Extracted from ./CompaniesTabCompaniesTab.tsx
import { Edit, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useCompaniesTabModel } from "./useCompaniesTabModel";
import { settingsSystemText, SettingsSystemMessage } from "@/i18n/catalog/settings-system";

/** Name, type and status of one company. */
function CompanyCardTitle({
  company,
  typeBadgeClass,
  typeLabel,
}: {
  company: ReturnType<typeof useCompaniesTabModel>["companies"][number];
  typeBadgeClass: string;
  typeLabel: string;
}) {
  return (
    <div className="flex items-start justify-between gap-2">
      <p className="font-semibold text-base leading-tight" data-testid={`text-company-name-${company.id}`}>
        {company.name}
      </p>
      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${typeBadgeClass}`}
          data-testid={`text-company-type-${company.id}`}
        >
          {typeLabel}
        </span>
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
            company.active
              ? "border-success-soft-border text-success-soft-foreground bg-success-soft"
              : "border-border text-muted-foreground bg-muted"
          }`}
          data-testid={`text-company-status-${company.id}`}
        >
          {company.active ? (
            <SettingsSystemMessage k="settings-system.active" />
          ) : (
            <SettingsSystemMessage k="settings-system.inactive2" />
          )}
        </span>
      </div>
    </div>
  );
}

export function renderCompanyCards({
  companySearch,
  companies,
  showInactive,
  handleEditCompany,
  setCompanyToDelete,
  setDeleteConfirmationCode,
  setForceDeleteWithHistory,
}: Pick<
  ReturnType<typeof useCompaniesTabModel>,
  | "companySearch"
  | "companies"
  | "showInactive"
  | "handleEditCompany"
  | "setCompanyToDelete"
  | "setDeleteConfirmationCode"
  | "setForceDeleteWithHistory"
>) {
  const q = companySearch.toLowerCase();
  const filtered = companies.filter(
    (c) =>
      (showInactive ? !c.active : c.active) &&
      (!q || c.name?.toLowerCase().includes(q) || c.code?.toLowerCase().includes(q))
  );

  if (filtered.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center py-10">
        {showInactive ? (
          <SettingsSystemMessage k="settings-system.noInactiveCompaniesMatch" />
        ) : (
          <SettingsSystemMessage k="settings-system.noActiveCompaniesMatch" />
        )}
      </p>
    );
  }
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {filtered.map((company) => {
        const isFactory = company.companyType === "factory" || company.companyType === "factory_v2";
        const isProperties = company.companyType === "properties";
        const isSupplierPartner = company.companyType === "supplier_partner";
        const isRetail = company.companyType === "retail";
        const parentCompany = companies.find((candidate) => Number(candidate.id) === Number(company.parentCompanyId));
        const resolveTypeLabel = () =>
          isFactory
            ? settingsSystemText("settings-system.factory")
            : isProperties
              ? settingsSystemText("settings-system.properties")
              : isSupplierPartner
                ? settingsSystemText("settings-system.supplierPartner")
                : isRetail
                  ? settingsSystemText("settings-system.retail")
                  : "ERP";
        const typeLabel = resolveTypeLabel();

        const accentClass = isFactory
          ? "bg-orange-500"
          : isProperties
            ? "bg-green-500"
            : isSupplierPartner
              ? "bg-destructive"
              : isRetail
                ? "bg-sky-500"
                : "bg-indigo-500";

        const typeBadgeClass = getTypeBadgeClass(isFactory, isProperties, isSupplierPartner, isRetail);

        const renderCompanyId = () => (
          <div className="flex flex-col gap-3 p-4 flex-1">
            <CompanyCardTitle company={company} typeBadgeClass={typeBadgeClass} typeLabel={typeLabel} />

            <div className="text-xs text-muted-foreground space-y-1">
              <p>
                {company.baseCurrency || "USD"}
                {company.displayCurrency && company.displayCurrency !== "none" ? ` · ${company.displayCurrency}` : ""}
              </p>
              {!isProperties && (
                <p data-testid={`text-company-parent-${company.id}`}>
                  <SettingsSystemMessage
                    k="settings-system.parent"
                    params={{
                      value: parentCompany ? (
                        `${parentCompany.name} (${parentCompany.code})`
                      ) : (
                        <SettingsSystemMessage k="settings-system.standaloneNoParent" />
                      ),
                    }}
                  />
                </p>
              )}
            </div>
          </div>
        );
        return (
          <div
            key={company.id}
            className="rounded-md border bg-card flex flex-col overflow-hidden"
            data-testid={`card-company-${company.id}`}
          >
            <div className={`h-1.5 w-full ${accentClass}`} />
            {renderCompanyId()}

            <div className="border-t px-4 py-2 flex justify-end gap-1">
              <Button
                size="icon"
                variant="ghost"
                onClick={() => handleEditCompany(company)}
                data-testid={`button-edit-company-${company.id}`}
                title={settingsSystemText("settings-system.editCompany2")}
              >
                <Edit className="h-4 w-4" />
              </Button>
              {!company.active && (
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    setCompanyToDelete(company);
                    setDeleteConfirmationCode("");
                    setForceDeleteWithHistory(false);
                  }}
                  data-testid={`button-delete-company-${company.id}`}
                  title={settingsSystemText("settings-system.deleteCompany")}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function getTypeBadgeClass(isFactory: boolean, isProperties: boolean, isSupplierPartner: boolean, isRetail: boolean) {
  return isFactory
    ? "border-warning-soft-border text-warning-soft-foreground bg-warning-soft"
    : isProperties
      ? "border-success-soft-border text-success-soft-foreground bg-success-soft"
      : isSupplierPartner
        ? "border-destructive-soft-border text-destructive-soft-foreground bg-destructive-soft"
        : isRetail
          ? "border-sky-200 text-sky-700 bg-sky-50 dark:border-sky-800 dark:text-sky-300 dark:bg-sky-950"
          : "border-indigo-200 text-indigo-700 bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300 dark:bg-indigo-950";
}
