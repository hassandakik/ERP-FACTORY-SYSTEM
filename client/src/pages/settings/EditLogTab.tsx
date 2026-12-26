import { History, Clock } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { AuditLog } from "./AuditLog";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsEditLogCatalog } from "@/i18n/catalog/settings-edit-log";

interface EditLogTabProps {
  selectedCompany: unknown;
}

export function EditLogTab({ selectedCompany: _selectedCompany }: EditLogTabProps) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-5 w-5" />
        <SectionHeading>{t("settings-edit-log.editLog")}</SectionHeading>
      </div>
      <p className="text-muted-foreground">{t("settings-edit-log.trackAllChangesMade")}</p>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4" />
            {t("settings-edit-log.recentChanges")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AuditLog />
        </CardContent>
      </Card>
    </div>
  );
}
