import { Plus, UserCog } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Unit } from "../types";
import { FormerTenantHistory } from "./FormerTenantHistory";
import { RentalUnitDocuments } from "./RentalUnitDocuments";
import { StartContractForm } from "./StartContractForm";
import type { UnitActionDetail } from "./UnitContractActionTabs";
import { VacantUnitInfoForm } from "./VacantUnitInfoForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

interface VacantUnitActionTabsProps {
  unit: Unit;
  detail: UnitActionDetail | undefined;
  apiBase: string;
  companyId: number | undefined;
  unitType: "WAREHOUSE" | "SHOP";
  testIdPrefix: string;
  showFormerTenants: boolean;
  recordChangesAllowed: boolean;
  recordChangeReason: string | undefined;
  onClose: () => void;
}

/** What can be done with a unit nobody rents: edit it, start a contract, see its documents and past tenants. */
export function VacantUnitActionTabs({
  unit,
  detail,
  apiBase,
  companyId,
  unitType,
  testIdPrefix,
  showFormerTenants,
  recordChangesAllowed,
  recordChangeReason,
  onClose,
}: VacantUnitActionTabsProps) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <Tabs defaultValue="contract" className="w-full">
      <TabsList aria-label={t("property-rental.rentalUnitActions")}>
        <TabsTrigger
          value="info"
          disabled={!recordChangesAllowed}
          title={recordChangeReason}
          data-testid={`tab-${testIdPrefix}-unit-info`}
        >
          <UserCog className="h-4 w-4 me-1" />
          {t("property-rental.editInfo")}
        </TabsTrigger>
        <TabsTrigger value="contract" data-testid={`tab-${testIdPrefix}-new-contract`}>
          <Plus className="h-4 w-4 me-1" />
          {t("property-rental.newContract")}
        </TabsTrigger>
        <TabsTrigger value="documents" data-testid={`tab-${testIdPrefix}-documents`}>
          {t("property-rental.documents")}
        </TabsTrigger>
        {showFormerTenants && <TabsTrigger value="former-tenants">{t("property-rental.formerTenants")}</TabsTrigger>}
      </TabsList>
      {showFormerTenants && companyId && (
        <TabsContent value="former-tenants">
          <FormerTenantHistory
            key={`${companyId}-${unit.id}`}
            unitId={unit.id}
            companyId={companyId}
            contracts={detail?.pastContracts}
          />
        </TabsContent>
      )}
      <TabsContent value="documents">
        <RentalUnitDocuments
          key={`${companyId}-${apiBase}-${unit.id}`}
          apiBase={apiBase}
          unitId={unit.id}
          companyId={companyId}
        />
      </TabsContent>
      <TabsContent value="info">
        <VacantUnitInfoForm unit={unit} testIdPrefix={testIdPrefix} />
      </TabsContent>
      <TabsContent value="contract">
        <StartContractForm unitId={unit.id} testIdPrefix={testIdPrefix} onClose={onClose} unitType={unitType} />
      </TabsContent>
    </Tabs>
  );
}
