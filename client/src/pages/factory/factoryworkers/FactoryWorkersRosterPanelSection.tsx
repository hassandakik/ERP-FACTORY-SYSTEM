import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryWorkersRosterPanel.tsx to keep that module under the source-size cap.
import { PeopleFilterPanel, PeopleFilterSelect } from "../people/PeopleRoster";
import { SALARY_RANGE_LABELS, useFactoryWorkersRosterPanelState } from "./useFactoryWorkersRosterPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function FactoryWorkersRosterPanelSection({
  advanceFilter,
  locationFilter,
  nationalityFilter,
  positionFilter,
  salaryRangeFilter,
  salaryTypeFilter,
  setAdvanceFilter,
  setLocationFilter,
  setNationalityFilter,
  setPositionFilter,
  setSalaryRangeFilter,
  setSalaryTypeFilter,
  setTransportFilter,
  transportFilter,
  uniqueLocations,
  uniqueNationalities,
  uniquePositions,
  uniqueSalaryTypes,
}: Pick<
  ReturnType<typeof useFactoryWorkersRosterPanelState>,
  | "advanceFilter"
  | "locationFilter"
  | "nationalityFilter"
  | "positionFilter"
  | "salaryRangeFilter"
  | "salaryTypeFilter"
  | "setAdvanceFilter"
  | "setLocationFilter"
  | "setNationalityFilter"
  | "setPositionFilter"
  | "setSalaryRangeFilter"
  | "setSalaryTypeFilter"
  | "setTransportFilter"
  | "transportFilter"
  | "uniqueLocations"
  | "uniqueNationalities"
  | "uniquePositions"
  | "uniqueSalaryTypes"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PeopleFilterPanel>
      <PeopleFilterSelect
        label={t("factory-staff.position")}
        value={positionFilter}
        onChange={setPositionFilter}
        allLabel={t("factory-staff.allPositions")}
        options={uniquePositions.map((value) => ({ value, label: value }))}
      />
      <PeopleFilterSelect
        label={t("factory-staff.location")}
        value={locationFilter}
        onChange={setLocationFilter}
        allLabel={t("factory-staff.allLocations")}
        options={uniqueLocations.map((value) => ({ value, label: value }))}
      />
      <PeopleFilterSelect
        label={t("factory-staff.salaryType")}
        value={salaryTypeFilter}
        onChange={setSalaryTypeFilter}
        allLabel={t("factory-staff.allTypes")}
        options={uniqueSalaryTypes.map((value) => ({ value, label: value }))}
      />
      <PeopleFilterSelect
        label={t("factory-staff.nationality")}
        value={nationalityFilter}
        onChange={setNationalityFilter}
        allLabel={t("factory-staff.allNationalities")}
        options={uniqueNationalities.map((value) => ({ value, label: value }))}
      />
      <SalaryRangeSection salaryRangeFilter={salaryRangeFilter} setSalaryRangeFilter={setSalaryRangeFilter} />
      <PeopleFilterSelect
        label={t("factory-staff.transport")}
        value={transportFilter}
        onChange={setTransportFilter}
        allLabel={t("factory-staff.all")}
        options={[
          { value: "has", label: t("factory-staff.hasTransportAllowance") },
          { value: "none", label: t("factory-staff.noTransportAllowance") },
        ]}
      />
      <PeopleFilterSelect
        label={t("factory-staff.advance")}
        value={advanceFilter}
        onChange={setAdvanceFilter}
        allLabel={t("factory-staff.all")}
        options={[
          { value: "has", label: t("factory-staff.hasOutstandingAdvance") },
          { value: "none", label: t("factory-staff.noAdvance") },
        ]}
      />
    </PeopleFilterPanel>
  );
}

function SalaryRangeSection({
  salaryRangeFilter,
  setSalaryRangeFilter,
}: {
  salaryRangeFilter: string;
  setSalaryRangeFilter: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PeopleFilterSelect
      label={t("factory-staff.salaryRange")}
      value={salaryRangeFilter}
      onChange={setSalaryRangeFilter}
      allLabel={t("factory-staff.allRanges")}
      options={Object.entries(SALARY_RANGE_LABELS).map(([value, label]) => ({ value, label }))}
    />
  );
}
