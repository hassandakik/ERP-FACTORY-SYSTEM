// Extracted from ./LiveSheets.tsx
import type { Dispatch, SetStateAction } from "react";
import { ExternalLink, Pencil, Sheet, Trash2 } from "lucide-react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { liveSheetsCatalog } from "@/i18n/catalog/live-sheets";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { avatarColor } from "@/lib/avatars";
import { cn } from "@/lib/utils";

export interface LiveSpreadsheet {
  id: number;
  name: string;
  url: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface SheetActions {
  isAdmin: boolean;
  openEdit: (s: LiveSpreadsheet) => void;
  setDeleteTarget: Dispatch<SetStateAction<LiveSpreadsheet | null>>;
}

export function LiveSheetsSheetList({ sheets, ...actions }: SheetActions & { sheets: LiveSpreadsheet[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {sheets.map((sheet) => (
        <SheetCard key={sheet.id} sheet={sheet} {...actions} />
      ))}
    </div>
  );
}

function SheetCard({ sheet, isAdmin, openEdit, setDeleteTarget }: SheetActions & { sheet: LiveSpreadsheet }) {
  const { t } = useModuleTranslation(liveSheetsCatalog);
  return (
    <article className={cn(SURFACE_CLASS, "flex flex-col gap-3 p-4")} data-testid={`card-sheet-${sheet.id}`}>
      <div className="flex items-start justify-between gap-3">
        <span className={cn("grid size-10 place-items-center rounded-lg border", avatarColor(sheet.name))}>
          <Sheet className="size-5" aria-hidden="true" />
        </span>
        {isAdmin && (
          <Badge variant={sheet.isActive ? "success" : "secondary"}>
            {sheet.isActive ? t("live-sheets.active") : t("live-sheets.inactive")}
          </Badge>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold" data-testid={`text-sheet-name-${sheet.id}`}>
          {sheet.name}
        </p>
        {sheet.description && (
          <p className="text-sm text-muted-foreground" data-testid={`text-sheet-desc-${sheet.id}`}>
            {sheet.description}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button asChild size="sm" variant="outline" className="gap-2">
          <a href={sheet.url} target="_blank" rel="noopener noreferrer" data-testid={`link-open-sheet-${sheet.id}`}>
            <ExternalLink className="size-4" aria-hidden="true" />
            {t("live-sheets.open")}
          </a>
        </Button>
        {isAdmin && (
          <div className="flex items-center gap-1">
            <Button
              aria-label={t("live-sheets.edit")}
              size="icon"
              variant="ghost"
              onClick={() => openEdit(sheet)}
              data-testid={`button-edit-sheet-${sheet.id}`}
            >
              <Pencil className="size-4" />
            </Button>
            <Button
              aria-label={t("live-sheets.delete")}
              size="icon"
              variant="ghost"
              onClick={() => setDeleteTarget(sheet)}
              data-testid={`button-delete-sheet-${sheet.id}`}
            >
              <Trash2 className="size-4 text-destructive" />
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
