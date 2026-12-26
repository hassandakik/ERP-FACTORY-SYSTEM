// Extracted from ./LiveSheets.tsx
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, Pencil, Trash2 } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { liveSheetsCatalog } from "@/i18n/catalog/live-sheets";

export interface LiveSpreadsheet {
  id: number;
  name: string;
  url: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function LiveSheetsSheetList({
  sheets,
  isAdmin,
  openEdit,
  setDeleteTarget,
}: {
  sheets: LiveSpreadsheet[];
  isAdmin: boolean;
  openEdit: (s: LiveSpreadsheet) => void;
  setDeleteTarget: Dispatch<SetStateAction<LiveSpreadsheet | null>>;
}) {
  const { t } = useModuleTranslation(liveSheetsCatalog);
  return (
    <div className="space-y-3">
      {sheets.map((sheet) => (
        <Card key={sheet.id} data-testid={`card-sheet-${sheet.id}`}>
          <CardContent className="p-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold truncate" data-testid={`text-sheet-name-${sheet.id}`}>
                    {sheet.name}
                  </span>
                  {isAdmin && !sheet.isActive && (
                    <Badge variant="secondary" className="text-xs">
                      {t("live-sheets.inactive")}
                    </Badge>
                  )}
                </div>
                {sheet.description && (
                  <p className="text-sm text-muted-foreground" data-testid={`text-sheet-desc-${sheet.id}`}>
                    {sheet.description}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isAdmin && (
                  <>
                    <Button
                      aria-label={t("live-sheets.edit")}
                      size="icon"
                      variant="ghost"
                      onClick={() => openEdit(sheet)}
                      data-testid={`button-edit-sheet-${sheet.id}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      aria-label={t("live-sheets.delete")}
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteTarget(sheet)}
                      data-testid={`button-delete-sheet-${sheet.id}`}
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </>
                )}
                <OpenSheetLink sheet={sheet} />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function OpenSheetLink({ sheet }: { sheet: LiveSpreadsheet }) {
  const { t } = useModuleTranslation(liveSheetsCatalog);
  return (
    <a href={sheet.url} target="_blank" rel="noopener noreferrer" data-testid={`link-open-sheet-${sheet.id}`}>
      <Button size="sm" className="gap-2">
        <ExternalLink className="w-4 h-4" />
        {t("live-sheets.open")}
      </Button>
    </a>
  );
}
