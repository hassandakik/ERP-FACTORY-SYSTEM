import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Settings2 } from "lucide-react";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  configProblem,
  DEFAULT_INTELLIGENCE_CONFIG,
  type IntelligenceConfig,
} from "@shared/factoryIntelligence/config";
import {
  INTELLIGENCE_FEATURES,
  type IntelligenceFeatureKey,
  type IntelligenceSwitches,
  normalizeSwitches,
} from "@shared/factoryIntelligence/features";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { SectionSaveBar } from "@/components/SectionSaveBar";
import { confirmAction } from "@/components/ConfirmHost";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/ui/page-shell";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Switch } from "@/components/ui/switch";
import { useCompany } from "@/contexts/CompanyContext";
import { useSectionSave } from "@/hooks/use-section-save";
import { API } from "@/lib/api/endpoints";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { errorText, SUITE, useSuiteCompany } from "../useReport";
import { ChangeHistory } from "./ChangeHistory";
import { ConfigSheet } from "./ConfigSheet";
import type { SettingChoices } from "./fields";

type SaveAction = "save" | "enable_all" | "disable_all" | "reset";
interface SettingsState {
  switches: IntelligenceSwitches;
  config: IntelligenceConfig;
  revision: number;
  updatedBy: string | null;
  updatedAt: string | null;
}
const NO_CHOICES: SettingChoices = { accounts: [], departments: [], destinations: [], companies: [] };
const every = (on: boolean) =>
  Object.fromEntries(INTELLIGENCE_FEATURES.map(({ key }) => [key, on])) as IntelligenceSwitches;

export default function IntelligenceSettings() {
  const { t } = useModuleTranslation(factoryCatalog);
  const { companyId } = useSuiteCompany();
  const queryKey = companyQueryKey(`${SUITE}/settings`, companyId);
  const query = useQuery<SettingsState>({ queryKey, enabled: !!companyId, retry: false, refetchOnWindowFocus: false });
  return (
    <PageShell>
      <PageHeader
        title={t("factory.ownerIntelligence.factoryIntelligence")}
        subtitle={t("factory.ownerIntelligence.tenOptionalAnalysisFeaturesTheyOnlyRead")}
      />
      {query.isPending && <LoadingState title={t("factory.ownerIntelligence.loadingSettings")} />}
      {query.isError && (
        <ErrorState
          title={t("factory.ownerIntelligence.theSettingsCouldNotBeLoaded")}
          description={errorText(query.error)}
          actionLabel={t("factory.ownerIntelligence.tryAgain")}
          onAction={() => void query.refetch()}
        />
      )}
      {query.data && <SettingsForm key={companyId} state={query.data} queryKey={queryKey} />}
    </PageShell>
  );
}

function SettingsForm({ state, queryKey }: { state: SettingsState; queryKey: readonly unknown[] }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const client = useQueryClient();
  const { companyId } = useSuiteCompany();
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState<IntelligenceFeatureKey | null>(null);
  const options = useQuery<SettingChoices>({
    queryKey: companyQueryKey(`${SUITE}/settings/options`, companyId),
    enabled: !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const write = async (action: SaveAction, switches: IntelligenceSwitches, config: IntelligenceConfig) => {
    const response = await factoryApiRequest("PUT", `${SUITE}/settings`, {
      expectedRevision: state.revision,
      action,
      switches,
      config,
    });
    client.setQueryData(queryKey, (await response.json()) as SettingsState);
    // The menu, the page guards and any open report follow at once.
    await Promise.all(
      [API.factory.settings.path, API.factory.myAccess.path].map((path) =>
        client.invalidateQueries({ queryKey: [path] })
      )
    );
  };
  const saved = { action: "save" as SaveAction, switches: normalizeSwitches(state.switches), config: state.config };
  const section = useSectionSave<{ action: SaveAction; switches: IntelligenceSwitches; config: IntelligenceConfig }>({
    saved,
    save: ({ action, switches, config }) => write(action, switches, config),
    successTitle: t("factory.ownerIntelligence.factoryIntelligenceSettingsSaved"),
    failureTitle: t("factory.ownerIntelligence.theSettingsWereNotSaved"),
    isEqual: (a, b) => JSON.stringify([a.switches, a.config]) === JSON.stringify([b.switches, b.config]),
  });
  const { draft, update } = section;
  const problem = configProblem(draft.config);
  const restore = async () => {
    const sure = await confirmAction({
      title: t("factory.ownerIntelligence.resetToDefaults2"),
      description: t("factory.ownerIntelligence.everyFeatureIsSwitchedOffAndEvery"),
      confirmText: t("factory.ownerIntelligence.resetToDefaults"),
    });
    if (sure) update({ action: "reset", switches: every(false), config: DEFAULT_INTELLIGENCE_CONFIG });
  };
  return (
    <>
      <SectionCard
        title={t("factory.ownerIntelligence.features")}
        description={t("factory.ownerIntelligence.aFeatureThatIsOffHasNo")}
        actions={
          <SwitchAll
            onSet={(on) => update({ action: on ? "enable_all" : "disable_all", switches: every(on) })}
            onReset={() => void restore()}
          />
        }
      >
        <FeatureSwitches
          saved={state.switches}
          draft={draft.switches}
          onSwitch={(key, on) => update({ action: "save", switches: { ...draft.switches, [key]: on } })}
          onConfigure={setOpen}
        />
        {problem && <p className="mb-3 text-sm text-destructive">{problem}</p>}
        <SectionSaveBar
          isDirty={section.isDirty}
          isSaving={section.isSaving}
          disabled={problem !== null}
          onSave={() => void section.save()}
          onReset={section.reset}
        />
      </SectionCard>
      <ChangeHistory revision={state.revision} />
      <ConfigSheet
        key={open ?? "closed"}
        feature={open}
        onClose={() => setOpen(null)}
        config={draft.config}
        choices={options.data ?? NO_CHOICES}
        isOwner={hasRolePermission(selectedCompany?.role ?? "", "company.owner_or_developer")}
        onChange={(name, change) =>
          update({ action: "save", config: { ...draft.config, [name]: { ...draft.config[name], ...change } } })
        }
      />
    </>
  );
}

function SwitchAll({ onSet, onReset }: { onSet: (on: boolean) => void; onReset: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <span className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => onSet(true)} data-testid="button-enable-all">
        {t("factory.ownerIntelligence.enableAll")}
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={() => onSet(false)} data-testid="button-disable-all">
        {t("factory.ownerIntelligence.disableAll")}
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={onReset} data-testid="button-reset-defaults">
        {t("factory.ownerIntelligence.resetToDefaults")}
      </Button>
    </span>
  );
}

function FeatureSwitches({
  saved,
  draft,
  onSwitch,
  onConfigure,
}: {
  saved: IntelligenceSwitches;
  draft: IntelligenceSwitches;
  onSwitch: (key: IntelligenceFeatureKey, on: boolean) => void;
  onConfigure: (key: IntelligenceFeatureKey) => void;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <ul className="divide-y">
      {INTELLIGENCE_FEATURES.map((feature) => {
        const on = draft[feature.key];
        return (
          <li key={feature.key} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1 basis-64">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {saved[feature.key] ? (
                  <Link href={feature.route} className="text-primary underline-offset-2 hover:underline">
                    {feature.label}
                  </Link>
                ) : (
                  feature.label
                )}
                <Badge variant={on ? "success" : "muted"}>
                  {on ? t("factory.ownerIntelligence.on") : t("factory.ownerIntelligence.off")}
                </Badge>
              </p>
              <p className="text-sm text-muted-foreground">{feature.description}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onConfigure(feature.key)}
              data-testid={`button-configure-${feature.key}`}
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              {t("factory.ownerIntelligence.configure")}
            </Button>
            <Switch
              checked={on}
              aria-label={feature.label}
              onCheckedChange={(next) => onSwitch(feature.key, next)}
              data-testid={`switch-${feature.key}`}
            />
          </li>
        );
      })}
    </ul>
  );
}
