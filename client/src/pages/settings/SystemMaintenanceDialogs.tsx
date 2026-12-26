import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Company } from "@shared/schema";
import type { SettingsMessageResult } from "./settingsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

interface ResetCompanyDataDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companies: Company[];
}

export function ResetCompanyDataDialog({ open, onOpenChange, companies }: ResetCompanyDataDialogProps) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<SettingsMessageResult | null>(null);

  const mutation = useSaveAction({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/companies/${id}/reset-data`, {});
      return res.json();
    },
    success: (data) => ({ title: t("settings-system.deleted"), description: data.message }),
    onSaved: (data) => {
      setResult(data);
    },
    errorTitle: t("settings-system.resetFailed"),
  });

  return (
    <AlertDialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) {
          setResult(null);
          setSelected("");
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("settings-system.resetCompanyData")}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-4 text-foreground">
              {!result ? (
                <>
                  <p className="text-sm text-muted-foreground">{t("settings-system.clearAllVouchersAnd")}</p>
                  <Select value={selected} onValueChange={setSelected}>
                    <SelectTrigger aria-label={t("settings-system.selectCompany")}>
                      <SelectValue placeholder={t("settings-system.selectCompany2")} />
                    </SelectTrigger>
                    <CompanyChoices companies={companies} />
                  </Select>
                </>
              ) : (
                <div className="p-4 bg-muted rounded-md">{result.message}</div>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("settings-system.close")}</AlertDialogCancel>
          {!result && (
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={!selected || mutation.isPending}
              onClick={(event) => {
                // Stay open to show what was cleared; closing would leave the message for the next visit.
                event.preventDefault();
                mutation.mutate(parseInt(selected));
              }}
            >
              {t("settings-system.resetAllData")}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CompanyChoices({ companies }: { companies: Company[] }) {
  return (
    <SelectContent>
      {companies.map((c) => (
        <SelectItem key={c.id} value={c.id.toString()}>
          {c.name}
        </SelectItem>
      ))}
    </SelectContent>
  );
}
