import { Box, Coins, Info, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";
import { useState } from "react";

export function OrderEditorNavigation({ linked }: { linked: boolean }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  const [active, setActive] = useState("items");
  const sections = [
    { id: "items", label: t("purchaseorderedit.items"), icon: Box },
    { id: "charges", label: t("purchaseorderedit.freightOtherCharges"), icon: Coins },
    { id: "details", label: t("purchaseorderedit.poDetails"), icon: Info },
    ...(linked ? [{ id: "linked", label: t("purchaseorderedit.linkedCompanies"), icon: Building2 }] : []),
  ];
  return (
    <nav
      aria-label={t("purchaseorderedit.editPurchaseOrder")}
      className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border bg-card p-1"
    >
      {sections.map(({ id, label, icon: Icon }) => (
        <Button
          key={id}
          size="sm"
          variant={active === id ? "default" : "ghost"}
          type="button"
          onClick={() => {
            setActive(id);
            document.getElementById("po-edit-" + id)?.scrollIntoView({ block: "start" });
          }}
        >
          <Icon className="h-4 w-4 me-1.5" />
          {label}
        </Button>
      ))}
    </nav>
  );
}
