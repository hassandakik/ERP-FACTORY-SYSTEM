import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DataTable } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { Switch } from "@/components/ui/switch";
import { settingsAiAssistantCatalog } from "@/i18n/catalog/settings-ai-assistant";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import type { AiConnectorPerson } from "@/lib/api/aiConnector";
import { API } from "@/lib/api/endpoints";
import type { AccessChange } from "./useAiConnectorChanges";

interface PeopleProps {
  people: AiConnectorPerson[];
  disabled: boolean;
  onChange: (change: AccessChange) => void;
}

/** Users of the open company, each with a switch for connecting an AI assistant. */
export function AiAssistantPeople({ people, disabled, onChange }: PeopleProps) {
  const { t } = useModuleTranslation(settingsAiAssistantCatalog);
  const { data: me } = useQuery<{ id: string }>({ queryKey: [API.auth.me.path] });
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const rows = people.filter((person) => person.username.toLowerCase().includes(wanted));

  const accessCell = (person: AiConnectorPerson) => {
    const mustAskAnother = person.id === me?.id && !person.enabled;
    if (mustAskAnother)
      return <span className="text-sm text-muted-foreground">{t("settings-ai-assistant.ownAccess")}</span>;
    return (
      <Switch
        checked={person.enabled}
        disabled={disabled}
        onCheckedChange={(enabled) => onChange({ employeeId: person.id, enabled })}
        aria-label={t("settings-ai-assistant.accessFor", { name: person.username })}
        data-testid={`switch-ai-access-${person.id}`}
      />
    );
  };

  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-semibold">{t("settings-ai-assistant.people")}</h3>
        <p className="text-sm text-muted-foreground">{t("settings-ai-assistant.peopleHelp")}</p>
      </div>
      <SearchField
        value={search}
        onValueChange={setSearch}
        placeholder={t("settings-ai-assistant.search")}
        aria-label={t("settings-ai-assistant.search")}
        data-testid="input-search-ai-people"
      />
      <DataTable
        rows={rows}
        rowKey={(person) => person.id}
        emptyMessage={t("settings-ai-assistant.noPeople")}
        columns={[
          { id: "person", header: t("settings-ai-assistant.person"), value: (person) => person.username },
          { id: "role", header: t("settings-ai-assistant.role"), value: (person) => person.role },
          { id: "access", header: t("settings-ai-assistant.access"), cell: accessCell },
        ]}
      />
    </section>
  );
}
