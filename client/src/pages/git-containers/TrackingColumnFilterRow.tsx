import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

/** The column filters as a row on phones, where the table has no heading, and the button that clears them. */
export function TrackingColumnFilterRow({
  menus,
  filtered,
  onClear,
}: {
  menus: ReactNode;
  filtered: boolean;
  onClear: () => void;
}) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <div
      className={cn("flex shrink-0 flex-wrap items-center gap-1", !filtered && "sm:hidden phone-land:flex")}
      aria-label={t("git-containers.trackingColumn")}
    >
      <div className="flex w-full min-w-0 gap-1 overflow-x-auto sm:hidden phone-land:flex [&>button]:shrink-0">
        {menus}
      </div>
      {filtered && (
        <Button type="button" variant="outline" size="sm" onClick={onClear}>
          {t("git-containers.clearColumnFilters")}
        </Button>
      )}
    </div>
  );
}
