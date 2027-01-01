import { API } from "@/lib/api/endpoints";
import { useState } from "react";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/queryClient";
import { simulationMethods, type SimulationMethod, type CustomAccessSimulation } from "@shared/customAccessSimulation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";

const reasons: Record<string, string> = {
  get read_policy_passed() {
    return settingsUsersText("settings-users.simulation.read_policy_passed");
  },
  get write_requires_handler() {
    return settingsUsersText("settings-users.simulation.write_requires_handler");
  },
  get legacy_or_transport() {
    return settingsUsersText("settings-users.simulation.legacy_or_transport");
  },
  get custom_read_denied() {
    return settingsUsersText("settings-users.simulation.custom_read_denied");
  },
  get custom_write_denied() {
    return settingsUsersText("settings-users.simulation.custom_write_denied");
  },
  get undeclared_method_or_route() {
    return settingsUsersText("settings-users.simulation.undeclared_method_or_route");
  },
  get outside_company_boundary() {
    return settingsUsersText("settings-users.simulation.outside_company_boundary");
  },
  get company_mismatch() {
    return settingsUsersText("settings-users.simulation.company_mismatch");
  },
  get role_denied() {
    return settingsUsersText("settings-users.simulation.role_denied");
  },
  get permission_denied() {
    return settingsUsersText("settings-users.simulation.permission_denied");
  },
  get no_saved_custom_type() {
    return settingsUsersText("settings-users.simulation.no_saved_custom_type");
  },
};

export function CustomEmployeeAccessSimulation({ companyId, userId }: { companyId: number; userId: string }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const [method, setMethod] = useState<SimulationMethod>("GET");
  const [path, setPath] = useState<string>(API.stockItems.list.path);
  const simulation = useSaveAction({
    mutationFn: async (input: { method: SimulationMethod; path: string }) => {
      const params = new URLSearchParams({ view: "customSimulation", companyId: String(companyId), ...input });
      const response = await apiRequest(
        "GET",
        API.user.featureOverrides.path + "/" + encodeURIComponent(userId) + "?" + params
      );
      const result: CustomAccessSimulation = await response.json();
      if (
        result.userId !== userId ||
        result.companyId !== companyId ||
        result.method !== input.method ||
        result.path !== input.path
      )
        throw new Error(settingsUsersText("settings-users.companyEmployeeOrRequest"));
      return result;
    },
    // The simulation panel shows the failure itself.
    errorTitle: shownOnScreen,
  });
  const result = simulation.data?.method === method && simulation.data.path === path ? simulation.data : null;
  return (
    <section className="mt-3 space-y-2 rounded border p-3">
      <h4 className="font-medium">{t("settings-users.checkSavedEmployeeApi")}</h4>
      <p className="text-sm text-muted-foreground">{t("settings-users.checksTheSelectedCompany")}</p>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t("settings-users.apiMethod")}
          className="rounded border bg-background p-2"
          value={method}
          onChange={(event) => setMethod(event.target.value as SimulationMethod)}
        >
          {simulationMethods.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <Input
          aria-label={t("settings-users.apiPath")}
          className="min-w-0 flex-1"
          value={path}
          maxLength={300}
          onChange={(event) => setPath(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          disabled={!path || simulation.isPending}
          onClick={() => simulation.mutate({ method, path })}
        >
          {t("settings-users.checkAccess")}
        </Button>
      </div>
      {simulation.isError && <p role="alert">{t("settings-users.unableToCheckAccess")}</p>}
      {!simulation.isPending && result && <SimulationResult result={result} />}
    </section>
  );
}

function SimulationResult({ result }: { result: CustomAccessSimulation }) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="space-y-2 text-sm" role="status">
      <strong>
        {result.decision === "denied"
          ? t("settings-users.denied")
          : result.decision === "conditional"
            ? t("settings-users.conditionalNotAnAuthorization")
            : t("settings-users.notEvaluated")}
      </strong>
      <p>{reasons[result.reason] ?? t("settings-users.furtherReviewRequired")}</p>
      <MembershipDetails result={result} />
      {result.pages && <SavedPageAccess pages={result.pages} />}
      {result.missingPermissions.length > 0 && (
        <p>{tNode("settings-users.missing", { missingPermissions: result.missingPermissions.join(", ") })}</p>
      )}
      {result.ruleIds.length > 0 && (
        <p className="break-all">{tNode("settings-users.matched", { ruleIds: result.ruleIds.join(", ") })}</p>
      )}
      {result.pendingPolicies.length > 0 && (
        <p>{tNode("settings-users.additionalPolicies", { pendingPolicies: result.pendingPolicies.join(", ") })}</p>
      )}
      <p className="text-muted-foreground">{t("settings-users.actualAccessStillDepends")}</p>
    </div>
  );
}

function MembershipDetails({ result }: { result: CustomAccessSimulation }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <dl className="grid gap-1 sm:grid-cols-2">
      <dt>{t("settings-users.savedTypeCompanyRole")}</dt>
      <dd>
        {result.typeName ?? t("settings-users.none")} / {result.role}
      </dd>
      <dt>{t("settings-users.assignedLocationId")}</dt>
      <dd>{result.assignedLocationId ?? t("settings-users.noAssignedLocation")}</dd>
      <dt>{t("settings-users.membershipDeleteFlag")}</dt>
      <dd>{result.canDeleteRecords ? t("settings-users.on") : t("settings-users.off")}</dd>
      <dt>{t("settings-users.daybookEditDays")}</dt>
      <dd>{result.daybookEditDays}</dd>
      {result.deletionDays !== undefined && (
        <>
          <dt>{t("settings-users.customDeletionWindow")}</dt>
          <dd>{result.deletionDays === null ? t("settings-users.unlimited") : result.deletionDays + " days"}</dd>
        </>
      )}
      {result.financialFields !== undefined && (
        <>
          <dt>{t("settings-users.selectedFinancialFieldGrants")}</dt>
          <dd>{result.financialFields.join(", ") || t("settings-users.none")}</dd>
        </>
      )}
    </dl>
  );
}

function SavedPageAccess({ pages }: { pages: NonNullable<CustomAccessSimulation["pages"]> }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <details className="rounded border p-2">
      <summary>{t("settings-users.savedPageAndApp")}</summary>
      <dl className="space-y-1 break-words">
        <dt>{t("settings-users.erpAppPageKeys")}</dt>
        <dd>
          {pages.hasErpAccess
            ? pages.erpPageKeys.join(", ") || t("settings-users.none")
            : t("settings-users.appDisabled")}
        </dd>
        <dt>{t("settings-users.factoryAppPageKeys")}</dt>
        <dd>
          {!pages.hasFactoryAccess
            ? t("settings-users.appDisabled")
            : pages.factoryFullAccess
              ? t("settings-users.existingFullPageList")
              : pages.factoryPageKeys.join(", ") || t("settings-users.none")}
        </dd>
        <dt>{t("settings-users.customRouteRestrictions")}</dt>
        <dd>
          {pages.routePaths === undefined
            ? t("settings-users.existingRouteBehavior")
            : pages.routePaths.join(", ") || t("settings-users.none")}
        </dd>
      </dl>
    </details>
  );
}
