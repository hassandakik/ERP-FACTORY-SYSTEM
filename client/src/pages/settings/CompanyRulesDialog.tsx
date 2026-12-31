import { SlidersHorizontal } from "lucide-react";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { switchableCompanyRules } from "@shared/companyRules";
import type { Company } from "@shared/schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useCompany } from "@/contexts/CompanyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";
import { CompanyRuleSwitches } from "./CompanyRuleSwitches";

/** Opens the special rules of a company; only an Owner or Developer may switch them. */
export function CompanyRulesDialog({ company }: { company: Company }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const { selectedCompany } = useCompany();
  const allowed = hasRolePermission(selectedCompany?.role, "company.owner_or_developer");
  if (!allowed || switchableCompanyRules(company).length === 0) return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" data-testid={`button-company-rules-${company.id}`}>
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {t("settings-system.specialRules")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("settings-system.specialRulesOf", { name: company.name })}</DialogTitle>
          <DialogDescription>{t("settings-system.specialRulesHint")}</DialogDescription>
        </DialogHeader>
        <CompanyRuleSwitches company={company} />
      </DialogContent>
    </Dialog>
  );
}
