import { useRef } from "react";
import { GripVertical } from "lucide-react";
import type { NamedPeriod } from "@shared/factoryIntelligence/calendar";
import { DEFAULT_PREFERENCES, type IntelligencePreferences } from "@shared/factoryIntelligence/requests";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { MoveButtons, moveItem } from "@/components/ui/move-buttons";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { orderPanels, type PanelGroup, type PanelInfo, toggled } from "./panels";
import { RefreshSelect } from "./ReportToolbar";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  panels: readonly PanelInfo[];
  preferences: IntelligencePreferences;
  onSave: (change: Partial<IntelligencePreferences>) => void;
};

function PanelRow({
  panel,
  first,
  last,
  preferences,
  onSave,
  onMove,
  onDragStart,
  onDrop,
}: {
  panel: PanelInfo;
  first: boolean;
  last: boolean;
  preferences: IntelligencePreferences;
  onSave: Props["onSave"];
  onMove: (by: number) => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { id, title, group } = panel;
  return (
    <li
      draggable
      onDragStart={onDragStart}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
      className="flex flex-wrap items-center gap-2 rounded-md border bg-card px-2 py-1"
      data-testid={`panel-${id}`}
    >
      <GripVertical
        className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground pointer-coarse:hidden"
        aria-hidden="true"
      />
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 text-sm">
        <Checkbox
          checked={!preferences.hidden.includes(id)}
          onCheckedChange={(shown) => onSave({ hidden: toggled(preferences.hidden, id, shown !== true) })}
        />
        <span className="min-w-0 wrap-break-word">{title}</span>
      </label>
      {group === "chart" && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Checkbox
            checked={preferences.wide.includes(id)}
            onCheckedChange={(wide) => onSave({ wide: toggled(preferences.wide, id, wide === true) })}
          />
          {t("factory.ownerIntelligence.fullWidth")}
        </label>
      )}
      <MoveButtons
        always
        label={title}
        onMoveUp={first ? undefined : () => onMove(-1)}
        onMoveDown={last ? undefined : () => onMove(1)}
      />
    </li>
  );
}

/** What this person sees on this page in this company: order, visibility, width, opening period and refresh. */
export function CustomizeSheet({ open, onOpenChange, panels, preferences, onSave }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const dragged = useRef<string | null>(null);
  const ordered = orderPanels(panels, (panel) => panel.id, preferences.order);
  const groups: { id: PanelGroup; title: string }[] = [
    { id: "kpi", title: t("factory.ownerIntelligence.figures") },
    { id: "chart", title: t("factory.ownerIntelligence.charts") },
    { id: "table", title: t("factory.ownerIntelligence.tables") },
  ];
  const periods: { id: NamedPeriod; label: string }[] = [
    { id: "today", label: t("factory.ownerIntelligence.today") },
    { id: "yesterday", label: t("factory.ownerIntelligence.yesterday") },
    { id: "this_week", label: t("factory.ownerIntelligence.thisWeek") },
    { id: "last_week", label: t("factory.ownerIntelligence.lastWeek") },
    { id: "this_month", label: t("factory.ownerIntelligence.thisMonth") },
    { id: "last_month", label: t("factory.ownerIntelligence.lastMonth") },
    { id: "this_year", label: t("factory.ownerIntelligence.thisYear") },
    { id: "last_year", label: t("factory.ownerIntelligence.lastYear") },
  ];
  const place = (group: PanelGroup, ids: string[]) =>
    onSave({
      order: groups.flatMap((entry) =>
        entry.id === group ? ids : ordered.filter((panel) => panel.group === entry.id).map((panel) => panel.id)
      ),
    });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg" data-testid="customize-sheet">
        <SheetHeader>
          <SheetTitle>{t("factory.ownerIntelligence.customizeThisPage")}</SheetTitle>
          <SheetDescription>{t("factory.ownerIntelligence.savedForYouInThisCompanyOnly")}</SheetDescription>
        </SheetHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>{t("factory.ownerIntelligence.opensWith")}</Label>
            <Select value={preferences.period} onValueChange={(period) => onSave({ period: period as NamedPeriod })}>
              <SelectTrigger className="h-9" aria-label={t("factory.ownerIntelligence.opensWith")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periods.map((period) => (
                  <SelectItem key={period.id} value={period.id}>
                    {period.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{t("factory.ownerIntelligence.automaticRefresh")}</Label>
            <RefreshSelect
              value={preferences.refreshSeconds}
              onChange={(seconds) => onSave({ refreshSeconds: seconds as IntelligencePreferences["refreshSeconds"] })}
            />
          </div>
        </div>
        {groups.map((group) => {
          const list = ordered.filter((panel) => panel.group === group.id);
          const ids = list.map((panel) => panel.id);
          if (list.length === 0) return null;
          return (
            <section key={group.id} className="space-y-2">
              <h3 className="text-sm font-medium">{group.title}</h3>
              <ul className="space-y-1.5">
                {list.map((panel, index) => (
                  <PanelRow
                    key={panel.id}
                    panel={panel}
                    first={index === 0}
                    last={index === list.length - 1}
                    preferences={preferences}
                    onSave={onSave}
                    onMove={(by) => place(group.id, moveItem(ids, index, index + by))}
                    onDragStart={() => {
                      dragged.current = panel.id;
                    }}
                    onDrop={() => {
                      const from = ids.indexOf(dragged.current ?? "");
                      dragged.current = null;
                      if (from >= 0) place(group.id, moveItem(ids, from, index));
                    }}
                  />
                ))}
              </ul>
            </section>
          );
        })}
        <Button
          type="button"
          variant="outline"
          onClick={() => onSave(DEFAULT_PREFERENCES)}
          data-testid="button-restore-layout"
        >
          {t("factory.ownerIntelligence.restoreDefaultLayout")}
        </Button>
      </SheetContent>
    </Sheet>
  );
}
