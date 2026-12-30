import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { useLinkedTradesEditorContentState } from "../intercompany/useLinkedTradesEditorContentState";
import { SharedInvoiceConfirmationCard } from "../intercompany/SharedInvoiceConfirmationCard";
import { RedistributeInvoiceCard } from "../intercompany/RedistributeInvoiceCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export function LinkedContainerChargePanel({ containerId }: { containerId: number }) {
  const { t } = useModuleTranslation(containersCatalog);
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  if (
    selectedCompany?.companyType !== "properties" ||
    !hasRolePermission(selectedCompany.role, "company.owner_or_developer")
  )
    return null;
  return (
    <section className="space-y-3">
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("containers.hideLinkedFreight") : t("containers.addLinkedFreight")}
      </Button>
      {open && <Charges containerId={containerId} />}
    </section>
  );
}

function Charges({ containerId }: { containerId: number }) {
  const { t } = useModuleTranslation(containersCatalog);
  const state = useLinkedTradesEditorContentState({ physicalContainerId: containerId, embedded: true });
  if (state.list.isLoading) return <p>{t("containers.loadingLinked")}</p>;
  if (state.list.isError || !state.trades.length) return <p role="alert">{t("containers.noEligibleLinked")}</p>;
  return (
    <>
      <SharedInvoiceConfirmationCard {...state} requireFreightCreditor />
      <RedistributeInvoiceCard {...state} />
    </>
  );
}
