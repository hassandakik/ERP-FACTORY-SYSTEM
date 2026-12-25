import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import { onlineOrderPath } from "@shared/retailOnlineOrderLink";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

/** Do not query an order under the wrong company session. Require a deliberate workspace switch. */
export function RetailOrderCompanySwitch({ order }: { order: { id: string; companyId: number } }) {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
  const { companies, selectCompany } = useCompany();
  const [, navigate] = useLocation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const company = companies.find(
    (c) =>
      c.id === order.companyId &&
      c.active &&
      c.companyType === "retail" &&
      ["Owner", "Admin"].includes(c.role ?? "") &&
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
      <h1 className="text-xl font-semibold">{t("panels.onlineRetailOrder")}</h1>
      {company ? (
        <>
          <p>{tNode("panels.switchReviewOrder", { name: company.name })}</p>
          <Button disabled={busy} onClick={() => void openOrder()}>
            {busy ? t("panels.switching") : t("panels.openOrder")}
          </Button>
          {failed && <p role="alert">{t("panels.couldNotSwitch")}</p>}
        </>
      ) : (
        <p role="alert">{t("panels.doNotAccessReview")}</p>
      )}
      <Button variant="outline" disabled={busy} onClick={() => navigate("/", { replace: true })}>
        {t("panels.backErp")}
      </Button>
    </main>
  );
}
