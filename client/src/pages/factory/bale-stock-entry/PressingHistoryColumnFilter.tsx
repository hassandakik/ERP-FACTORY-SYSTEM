import { ColumnFilterMenu, type ColumnFilterOptionsPage } from "@/components/ui/column-filter-menu";
import {
  pressingHistoryContract,
  pressingHistoryKinds,
  pressingHistoryLabels,
  type PressingHistoryField,
} from "@shared/pressingHistoryColumnFilters";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import type { PressingReportFilters } from "@shared/pressingReportContracts";
import { pressingParams } from "../pressing-scanner/pressingReportClient";
import { API } from "@/lib/api/endpoints";
import { apiGetFresh } from "@/lib/api/request";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
export function PressingHistoryColumnFilter({
  field,
  filters,
  companyId,
  userId,
  headerFilters,
  setHeaderFilters,
  surface,
}: {
  field: PressingHistoryField;
  filters: PressingReportFilters;
  companyId: number;
  userId: string;
  headerFilters: string;
  setHeaderFilters: (value: string) => void;
  surface: string;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const contract = pressingHistoryContract(filters.mode);
  const headers = contract.parse(headerFilters || undefined) ?? contract.empty;
  function save(next: typeof headers) {
    if (!contract.fits(next)) return t("factory-production.tooManySelectedValues");
    setHeaderFilters(contract.encode(next) ?? "");
  }
  function apply(selection?: HeaderSelection) {
    const next = { ...headers, filters: { ...headers.filters }, conditions: { ...headers.conditions } };
    delete next.conditions[field];
    if (selection) next.filters[field] = selection;
    else delete next.filters[field];
    return save(next);
  }
  return (
    <ColumnFilterMenu
      label={pressingHistoryLabels[field]}
      testId={`pressing-history-${surface}-${field}`}
      selection={headers.filters[field]}
      condition={{
        kind: pressingHistoryKinds[field],
        current: headers.conditions?.[field],
        save: (condition) => {
          const next = {
            ...headers,
            filters: { ...headers.filters },
            conditions: { ...headers.conditions, [field]: condition },
          };
          delete next.filters[field];
          return save(next);
        },
      }}
      sort={headers.sort?.field === field ? headers.sort.direction : undefined}
      onApply={apply}
      onSort={(direction) => save({ ...headers, sort: direction ? { field, direction } : undefined })}
      queryKey={["pressing-history-column", companyId, userId, { ...filters, page: 1 }, headerFilters, field]}
      loadOptions={async (search, offset, signal): Promise<ColumnFilterOptionsPage> => {
        const params = pressingParams({ ...filters, page: 1, asOf: undefined });
        params.set("history", "complete");
        params.set("historyCompanyId", String(companyId));
        params.set("headerField", field);
        params.set("headerSearch", search);
        params.set("headerOffset", String(offset));
        if (headerFilters) params.set("headerFilters", headerFilters);
        return apiGetFresh<ColumnFilterOptionsPage>(
          API.factory.pressingReport.path + "?" + params,
          factoryProductionText("factory-production.couldNotLoadCompletePressing"),
          { signal }
        );
      }}
    />
  );
}
