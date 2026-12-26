import { Pencil } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

const STATUS_KEYS = ["P", "A", "L", "H"];
const KEY_CLASS = "mx-1 px-1 rounded-sm border text-[11px]";

export function AttendanceEditHint() {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center gap-2 rounded-xl border border-info-soft-border bg-info-soft px-4 py-3 text-xs text-muted-foreground print:hidden">
      <Pencil className="h-3.5 w-3.5 shrink-0" />
      <span>
        {t("factory-staff.clickOrTapACell")}
        <span className="pointer-coarse:hidden">
          {" "}
          {tNode("factory-staff.orPressWhenFocusedClears", {
            keys: STATUS_KEYS.map((statusKey) => (
              <kbd key={statusKey} className={KEY_CLASS}>
                {statusKey}
              </kbd>
            )),
            delete: <kbd className={KEY_CLASS}>Del</kbd>,
          })}
        </span>
      </span>
    </div>
  );
}
