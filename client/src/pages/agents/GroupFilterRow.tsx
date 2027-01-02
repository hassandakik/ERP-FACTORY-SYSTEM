// Extracted from ./GlobalLedgerListParts.tsx
import type { GlobalLedgerGroup } from "@shared/globalLedgerPolicy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";

export function GroupFilterRow({
  groups,
  groupFilter,
  onChange,
}: {
  groups: GlobalLedgerGroup[];
  groupFilter: string;
  onChange: (value: string) => void;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className="min-w-0 flex-1 rounded-md border bg-background p-2 text-sm"
        aria-label={t("agents.filterAccountGroup")}
        value={groupFilter}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="all">{t("agents.allGroups")}</option>
        <option value="ungrouped">{t("agents.ungrouped")}</option>
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.name}
          </option>
        ))}
      </select>
    </div>
  );
}
