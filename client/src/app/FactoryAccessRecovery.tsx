import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryAccessRecoveryCatalog } from "@/i18n/catalog/factory-access-recovery";
import { useState } from "react";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";

interface FactoryAccessRecoveryProps {
  onRetry: () => Promise<void>;
  onLogout: () => Promise<void>;
}

/** An authenticated recovery surface, not a Factory business-data shell. */
export function FactoryAccessRecovery({ onRetry, onLogout }: FactoryAccessRecoveryProps) {
  const { t } = useModuleTranslation(factoryAccessRecoveryCatalog);
  const { selectedCompany, companies, selectCompany } = useCompany();
  const [, navigate] = useLocation();
  const { busy, error, setError, run } = useRecoveryAction();
  const otherCompanies = companies.filter((company) => company.active && company.id !== selectedCompany?.id);

  return (
    <ErrorState
      className="h-full min-h-64 border-0 bg-transparent"
      title="Signed in — Factory access is restricted"
      description="Your account is signed in, but Factory access is not available for the selected company. Ask your administrator to check the Factory module and your assigned pages, then check access again."
      action={
        <div className="flex w-full max-w-sm flex-col gap-2">
          {selectedCompany && <p className="text-sm font-medium">{selectedCompany.name}</p>}
          <Button
            type="button"
            aria-label={t("checkAccessAgain")}
            variant="outline"
            disabled={busy}
            onClick={() => void run(onRetry)}
          >
            {t("checkAccessAgain")}
          </Button>
          {otherCompanies.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">{t("switchAssignedCompany")}</p>
          )}
          {otherCompanies.map((company) => (
            <Button
              key={company.id}
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  if (!(await selectCompany(company))) {
                    setError("Could not switch company. Please try again.");
                    return;
                  }
                  navigate("/", { replace: true });
                })
              }
            >
              {company.name}
            </Button>
          ))}
          <Button
            type="button"
            aria-label={t("signOut")}
            variant="ghost"
            disabled={busy}
            onClick={() => void run(onLogout)}
          >
            {t("signOut")}
          </Button>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>
      }
    />
  );
}

function useRecoveryAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      setError("The action could not be completed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, setError, run };
}
