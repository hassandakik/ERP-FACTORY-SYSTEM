import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { API } from "@/lib/api/endpoints";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { MasterDataCreateDialog } from "@/pages/accountingcreate/MasterDataCreateDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";
import type { useAccountsState } from "./useAccountsState";

interface CreateAccountButtonProps {
  model: Pick<
    ReturnType<typeof useAccountsState>["model"],
    "selectedCompany" | "modePrefix" | "navigate" | "refetchAccounts"
  >;
}

/** ERP creates the ledger account here; Factory and Properties keep their own Create page. */
export function CreateAccountButton({ model }: CreateAccountButtonProps) {
  const createPagePath = model.modePrefix ? `${model.modePrefix}/create` : null;
  const { t } = useModuleTranslation(accountsCatalog);
  const { canCreate } = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  if (!createPagePath && !canCreate("POST", API.ledgerAccounts.list.path)) return null;
  return (
    <>
      <Button
        data-testid="button-create-account"
        disabled={!model.selectedCompany}
        onClick={() => (createPagePath ? model.navigate(createPagePath) : setOpen(true))}
      >
        <Plus className="w-4 h-4 me-2" /> {t("accounts.createLabel")}
      </Button>
      <MasterDataCreateDialog
        entityType="ledger"
        open={open}
        onOpenChange={setOpen}
        onCreated={() => void model.refetchAccounts()}
      />
    </>
  );
}
