import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { Plus, Trash2, Loader2 } from "lucide-react";
import { type Company, type LedgerAccount } from "@shared/schema";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog, settingsPreferencesText } from "@/i18n/catalog/settings-preferences";

/** Liability accounts to choose from. */
function CreditAccountOptions({ liabilityAccounts }: { liabilityAccounts: readonly { id: number; name: string }[] }) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <SelectContent>
      <SelectItem value="none">{t("settings-preferences.notSet")}</SelectItem>
      {liabilityAccounts.map((acc) => (
        <SelectItem key={acc.id} value={acc.id.toString()}>
          {acc.name}
        </SelectItem>
      ))}
      <SelectItem value="create_new" className="text-primary font-medium">
        {t("settings-preferences.createNewAccount")}
      </SelectItem>
    </SelectContent>
  );
}

export function ParentCreditAccountSelect({ company }: { company: Pick<Company, "id"> }) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [isCreating, setIsCreating] = useState(false);
  const [newAccountName, setNewAccountName] = useState("");

  const { data: companySettings } = useQuery({
    queryKey: ["/api/company-settings", company.id],
    queryFn: async () => {
      try {
        const res = await fetch(`/api/company-settings?companyId=${company.id}`, { credentials: "include" });
        if (res.status === 404) return { companyId: company.id, parentCreditAccountId: null };
        if (!res.ok) throw new Error(settingsPreferencesText("settings-preferences.failedToFetchSettings"));
        return res.json();
      } catch {
        return { companyId: company.id, parentCreditAccountId: null };
      }
    },
  });

  const { data: ledgerAccounts = [] } = useQuery<LedgerAccount[]>({
    queryKey: [API.ledgerAccounts.picker.path, company.id],
    queryFn: async () => {
      try {
        const res = await fetch(`/api/ledger-accounts?profile=picker&companyId=${company.id}`, {
          credentials: "include",
        });
        if (!res.ok) return [];
        return res.json();
      } catch {
        return [];
      }
    },
  });

  const liabilityAccounts = ledgerAccounts.filter(
    (acc) => acc.accountType === "Liability" && acc.active && !acc.deletedAt
  );

  const updateSettingsMutation = useSaveAction({
    mutationFn: async (parentCreditAccountId: number | null) => {
      const res = await modeApiRequest("POST", "/api/company-settings", {
        companyId: company.id,
        parentCreditAccountId,
      });
      return res.json();
    },
    invalidate: [["/api/company-settings"], [API.companies.list.path]],
    success: {
      title: t("settings-preferences.saved"),
      description: t("settings-preferences.parentCreditAccountUpdated"),
    },
    errorTitle: t("settings-preferences.saveFailed"),
  });

  const createAccountMutation = useSaveAction({
    mutationFn: async (name: string) => {
      const res = await modeApiRequest("POST", API.ledgerAccounts.list.path, {
        companyId: company.id,
        name,
        accountType: "Liability",
        subType: "Current Liability",
      });
      return res.json();
    },
    invalidate: [[API.ledgerAccounts.list.path]],
    onSaved: (newAccount) => {
      updateSettingsMutation.mutate(newAccount.id);
      setIsCreating(false);
      setNewAccountName("");
    },
    errorTitle: t("settings-preferences.errorCreatingAccount"),
  });

  const currentAccountId = companySettings?.parentCreditAccountId;
  const currentAccount = ledgerAccounts.find((acc) => acc.id === currentAccountId);

  if (isCreating) {
    return (
      <div className="flex gap-1 items-center">
        <Input
          value={newAccountName}
          onChange={(e) => setNewAccountName(e.target.value)}
          aria-label={t("settings-preferences.accountName")}
          placeholder={t("settings-preferences.accountName2")}
          className="h-8 w-32 text-xs"
          data-testid={`input-new-credit-account-${company.id}`}
        />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => newAccountName && createAccountMutation.mutate(newAccountName)}
          aria-label={t("settings-preferences.save")}
          disabled={!newAccountName || createAccountMutation.isPending}
          data-testid={`button-save-credit-account-${company.id}`}
        >
          <AddAccountIcon saving={createAccountMutation.isPending} />
        </Button>
        <CancelNewAccountButton setIsCreating={setIsCreating} setNewAccountName={setNewAccountName} company={company} />
      </div>
    );
  }

  return (
    <Select
      value={currentAccountId?.toString() || "none"}
      onValueChange={(value) => {
        if (value === "create_new") {
          setIsCreating(true);
        } else {
          const accountId = value === "none" ? null : parseInt(value, 10);
          updateSettingsMutation.mutate(accountId);
        }
      }}
      disabled={updateSettingsMutation.isPending}
    >
      <SelectTrigger
        aria-label={t("settings-preferences.parentCreditAccount")}
        className="w-40 h-8 text-xs"
        data-testid={`select-credit-account-${company.id}`}
      >
        <SelectValue placeholder={t("settings-preferences.notSet")}>
          {currentAccount ? currentAccount.name : t("settings-preferences.notSet")}
        </SelectValue>
      </SelectTrigger>
      <CreditAccountOptions liabilityAccounts={liabilityAccounts} />
    </Select>
  );
}

const AddAccountIcon = ({ saving }: { saving: boolean }) =>
  saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />;

function CancelNewAccountButton({
  setIsCreating,
  setNewAccountName,
  company,
}: {
  setIsCreating: (value: boolean) => void;
  setNewAccountName: (value: string) => void;
  company: Pick<Company, "id">;
}) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <Button
      type="button"
      aria-label={t("settings-preferences.cancel")}
      size="sm"
      variant="ghost"
      onClick={() => {
        setIsCreating(false);
        setNewAccountName("");
      }}
      data-testid={`button-cancel-credit-account-${company.id}`}
    >
      <Trash2 className="h-3 w-3" />
    </Button>
  );
}
