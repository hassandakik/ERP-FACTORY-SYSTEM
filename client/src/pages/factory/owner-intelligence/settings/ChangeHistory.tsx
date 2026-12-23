import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/SectionCard";
import { DataTable } from "@/components/ui/data-table";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useFormatters } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { SUITE, useSuiteCompany } from "../useReport";

type Action = "save" | "enable_all" | "disable_all" | "reset";
interface SettingEvent {
  id: number;
  action: Action;
  changedByName: string;
  changes: { field: string; from: unknown; to: unknown }[];
  createdAt: string;
}

const show = (value: unknown) =>
  value === null || value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);

export function ChangeHistory({ revision }: { revision: number }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { formatDateTime } = useFormatters();
  const { companyId } = useSuiteCompany();
  const query = useQuery<SettingEvent[]>({
    // A new revision has a new history.
    queryKey: [...companyQueryKey(`${SUITE}/settings/history`, companyId), revision],
    enabled: !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const actions: Record<Action, string> = {
    save: t("factory.ownerIntelligence.saved"),
    enable_all: t("factory.ownerIntelligence.enableAll"),
    disable_all: t("factory.ownerIntelligence.disableAll"),
    reset: t("factory.ownerIntelligence.resetToDefaults"),
  };
  return (
    <SectionCard
      title={t("factory.ownerIntelligence.changeHistory")}
      description={t("factory.ownerIntelligence.whoSwitchedFeaturesOnOrOffAnd")}
      data-testid="intelligence-history"
    >
      <DataTable
        aria-label={t("factory.ownerIntelligence.changeHistory")}
        rows={query.data ?? []}
        rowKey={(event) => event.id}
        loading={query.isPending}
        emptyMessage={
          query.isError
            ? t("factory.ownerIntelligence.theHistoryCouldNotBeLoaded")
            : t("factory.ownerIntelligence.noChangesYet")
        }
        columns={[
          {
            id: "when",
            header: t("factory.ownerIntelligence.when"),
            phone: "title",
            cell: (event) => formatDateTime(event.createdAt),
          },
          { id: "who", header: t("factory.ownerIntelligence.user"), cell: (event) => event.changedByName },
          { id: "action", header: t("factory.ownerIntelligence.action"), cell: (event) => actions[event.action] },
          {
            id: "changes",
            header: t("factory.ownerIntelligence.changes"),
            phone: "wide",
            cell: (event) => (
              <ul className="space-y-0.5 text-sm">
                {event.changes.map((change) => (
                  <li key={change.field} className="wrap-break-word">
                    {change.field}: {show(change.from)} → {show(change.to)}
                  </li>
                ))}
              </ul>
            ),
          },
        ]}
      />
    </SectionCard>
  );
}
