import { ErrorText } from "@/components/error-help/ErrorText";
import { RecoveryLabel } from "@/i18n/catalog/factory-access-recovery";
import { useState, type ComponentProps } from "react";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

interface FactoryAccessRecoveryProps {
  onRetry: () => Promise<void>;
  onLogout: () => Promise<void>;
}

interface RecoveryButtonProps {
  k: ComponentProps<typeof RecoveryLabel>["k"];
  /** Plain-English accessible name; the interface translator translates it at runtime. */
  label: string;
  variant: "outline" | "ghost";
  disabled: boolean;
  onClick: () => void;
}

function RecoveryButton({ k, label, variant, disabled, onClick }: RecoveryButtonProps) {
  return (
    <Button type="button" variant={variant} aria-label={label} disabled={disabled} onClick={onClick}>
      <RecoveryLabel k={k} />
    </Button>
  );
}

/** An authenticated recovery surface, not a Factory business-data shell. */
export function FactoryAccessRecovery({ onRetry, onLogout }: FactoryAccessRecoveryProps) {
  const { t } = useModuleTranslation(shellCatalog);
  const { selectedCompany, companies, selectCompany } = useCompany();
  const [, navigate] = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const otherCompanies = companies.filter((company) => company.active && company.id !== selectedCompany?.id);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      setError(t("shell.theActionCouldNot"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ErrorState
      className="h-full min-h-64 border-0 bg-transparent"
      title={t("shell.signedInFactoryAccess")}
      description={t("shell.yourAccountIsSigned")}
      action={
        <div className="flex w-full max-w-sm flex-col gap-2">
          {selectedCompany && <p className="text-sm font-medium">{selectedCompany.name}</p>}
          <CheckAccessAgainButton busy={busy} run={run} onRetry={onRetry} />
          {otherCompanies.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              <RecoveryLabel k="switchAssignedCompany" />
            </p>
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
                    setError(t("shell.couldNotSwitchCompany"));
                    return;
                  }
                  navigate("/", { replace: true });
                })
              }
            >
              {company.name}
            </Button>
          ))}
          <RecoveryButton
            k="signOut"
            label={t("shell.signOut")}
            variant="ghost"
            disabled={busy}
            onClick={() => void run(onLogout)}
          />
          {error && (
            <ErrorText className="text-sm text-destructive" role="alert">
              {error}
            </ErrorText>
          )}
        </div>
      }
    />
  );
}

function CheckAccessAgainButton({
  busy,
  run,
  onRetry,
}: {
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  onRetry: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <RecoveryButton
      k="checkAccessAgain"
      label={t("shell.checkAccessAgain")}
      variant="outline"
      disabled={busy}
      onClick={() => void run(onRetry)}
    />
  );
}
