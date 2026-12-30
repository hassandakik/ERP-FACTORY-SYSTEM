import { isRoleIn, ADMIN_OR_OWNER_ROLES } from "@shared/roleGroups";
import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { onlineOrderPath } from "@shared/retailOnlineOrderLink";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

/** Do not query an order under the wrong company session. Require a deliberate workspace switch. */
export function RetailOrderCompanySwitch({ order }: { order: { id: string; companyId: number } }) {
  const { t, tNode } = useModuleTranslation(shellCatalog);
  const { companies, selectCompany } = useCompany();
  const [, navigate] = useLocation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const company = companies.find(
    (c) =>
      c.id === order.companyId &&
      c.active &&
      c.companyType === "retail" &&
      isRoleIn(ADMIN_OR_OWNER_ROLES, c.role) &&
      !c.assignedLocationId &&
      !c.posViewOnly
  );
  async function openOrder() {
    if (!company || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (await selectCompany(company)) navigate(onlineOrderPath(order.id, order.companyId), { replace: true });
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">{t("shell.onlineRetailOrder")}</h1>
      {company ? (
        <>
          <p>{tNode("shell.switchReviewOrder", { name: company.name })}</p>
          <Button isLoading={busy && t("shell.switching")} onClick={() => void openOrder()}>
            {t("shell.openOrder")}
          </Button>
          {failed && <p role="alert">{t("shell.couldNotSwitch")}</p>}
        </>
      ) : (
        <p role="alert">{t("shell.doNotAccessReview")}</p>
      )}
      <Button variant="outline" disabled={busy} onClick={() => navigate("/", { replace: true })}>
        {t("shell.backErp")}
      </Button>
    </main>
  );
}
