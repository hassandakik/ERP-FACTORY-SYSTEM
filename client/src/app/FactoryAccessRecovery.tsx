import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { RecoveryLabel } from "@/i18n/catalog/factory-access-recovery";
import { useState, type ComponentProps } from "react";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";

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
      setError("The action could not be completed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ErrorState
      className="h-full min-h-64 border-0 bg-transparent"
      title="Signed in — Factory access is restricted"
      description="Your account is signed in, but Factory access is not available for the selected company. Ask your administrator to check the Factory module and your assigned pages, then check access again."
      action={
        <div className="flex w-full max-w-sm flex-col gap-2">
          {selectedCompany && <p className="text-sm font-medium">{selectedCompany.name}</p>}
          <RecoveryButton
            k="checkAccessAgain"
            label="Check access again"
            variant="outline"
            disabled={busy}
            onClick={() => void run(onRetry)}
          />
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
          <RecoveryButton
            k="signOut"
            label="Sign out"
            variant="ghost"
            disabled={busy}
            onClick={() => void run(onLogout)}
          />
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
              <ErrorHelpButton />
            </p>
          )}
        </div>
      }
    />
  );
}
