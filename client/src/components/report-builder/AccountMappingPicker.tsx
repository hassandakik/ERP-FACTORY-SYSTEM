import { Button } from "@/components/ui/button";
import type { ReportAccountIdentity } from "@shared/reportBuilder/dataSources";
import type { AccountPickerRow } from "@shared/reportBuilder/accountGroups";
import { toggleMember, type MappingAdapter, type MappingCatalog } from "./mappingModel";
import { useAccountSearch, useGuardedRequests, useSavedAccountGroups } from "./useAccountPicker";
import {
  AccountResultList,
  AccountSearchFilters,
  PickerStatus,
  SavedGroupControls,
  SelectedAccountList,
} from "./AccountPickerSections";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
interface Props {
  catalog: MappingCatalog;
  adapter?: MappingAdapter;
  members: ReportAccountIdentity[];
  onChange: (members: ReportAccountIdentity[]) => void;
  disabled: boolean;
}
export function AccountMappingPicker({ catalog, adapter, members, onChange, disabled }: Props) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  const requests = useGuardedRequests(disabled);
  const { filters, rows, next, search } = useAccountSearch(catalog, adapter, requests);
  const saved = useSavedAccountGroups({ catalog, adapter, members, onChange, requests });
  const toggle = (r: AccountPickerRow) => {
    try {
      onChange(toggleMember(members, r, catalog));
      requests.setError("");
    } catch {
      requests.setError("Account selection limit or scope exceeded.");
    }
  };
  return (
    <fieldset disabled={disabled || requests.busy} className="space-y-3 rounded border p-3">
      <legend className="px-1 font-medium">
        {tNode("report-builder.accountSelection", { count: members.length })}
      </legend>
      {!adapter && <p className="text-sm text-muted-foreground">{t("report-builder.authorizedAccount")}</p>}
      <AccountSearchFilters catalog={catalog} filters={filters} />
      <Button type="button" disabled={!adapter || !filters.company} onClick={() => search(null)}>
        {t("report-builder.searchAccounts")}
      </Button>
      {next !== null && (
        <Button type="button" variant="outline" onClick={() => search(next)}>
          {t("report-builder.nextResults")}
        </Button>
      )}
      <AccountResultList rows={rows} members={members} onToggle={toggle} />
      <SelectedAccountList catalog={catalog} members={members} onChange={onChange} />
      <SavedGroupControls adapter={adapter} saved={saved} memberCount={members.length} />
      <PickerStatus busy={requests.busy} notice={requests.notice} error={requests.error} />
    </fieldset>
  );
}
