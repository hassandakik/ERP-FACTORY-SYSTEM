import { API } from "@/lib/api/endpoints";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/queryClient";
import { simulationMethods, type SimulationMethod, type CustomAccessSimulation } from "@shared/customAccessSimulation";

const reasons: Record<string, string> = {
  read_policy_passed: "The reviewed read restrictions pass.",
  write_requires_handler:
    "The selected operation passes the reviewed action restrictions with an empty hypothetical body.",
  legacy_or_transport: "The saved type does not restrict this operation at the custom action stage.",
  custom_read_denied: "The saved type does not permit this data read.",
  custom_write_denied: "The saved type does not permit this business action.",
  undeclared_method_or_route: "No registered endpoint for this method and path.",
  outside_company_boundary: "This route is outside the company-bound simulation.",
  company_mismatch: "The requested company differs from the selected company.",
  role_denied: "The employee's company role is not permitted.",
  permission_denied: "Required permission keys are missing.",
  no_saved_custom_type: "This employee does not have a saved custom type in this company. Save the type first.",
};

export function CustomEmployeeAccessSimulation({ companyId, userId }: { companyId: number; userId: string }) {
  const [method, setMethod] = useState<SimulationMethod>("GET");
  const [path, setPath] = useState<string>(API.stockItems.list.path);
  const simulation = useMutation({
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
        throw new Error("Company, employee or request changed.");
      return result;
    },
  });
  const result = simulation.data?.method === method && simulation.data.path === path ? simulation.data : null;
  return (
    <section className="mt-3 space-y-2 rounded border p-3">
      <h4 className="font-medium">Check saved employee API access</h4>
      <p className="text-sm text-muted-foreground">
        Checks the selected company and saved permissions only. No impersonation, requests to business endpoints, or
        changes. Unsaved edits are not included.
      </p>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="API method"
          className="rounded border bg-background p-2"
          value={method}
          onChange={(event) => setMethod(event.target.value as SimulationMethod)}
        >
          {simulationMethods.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <Input
          aria-label="API path"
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
          Check access
        </Button>
      </div>
      {simulation.isError && <p role="alert">Unable to check access. Confirm the employee, company and API path.</p>}
      {!simulation.isPending && result && <SimulationResult result={result} />}
    </section>
  );
}

function SimulationResult({ result }: { result: CustomAccessSimulation }) {
  return (
    <div className="space-y-2 text-sm" role="status">
      <strong>
        {result.decision === "denied"
          ? "Denied"
          : result.decision === "conditional"
            ? "Conditional — not an authorization"
            : "Not evaluated"}
      </strong>
      <p>{reasons[result.reason] ?? "Further review required."}</p>
      <MembershipDetails result={result} />
      {result.pages && <SavedPageAccess pages={result.pages} />}
      {result.missingPermissions.length > 0 && <p>Missing: {result.missingPermissions.join(", ")}</p>}
      {result.ruleIds.length > 0 && <p className="break-all">Matched: {result.ruleIds.join(", ")}</p>}
      {result.pendingPolicies.length > 0 && <p>Additional policies: {result.pendingPolicies.join(", ")}</p>}
      <p className="text-muted-foreground">
        Actual access still depends on session, company pin, record ownership, location, request body, accounting rules,
        deletion dates and handler checks. No target record was read.
      </p>
    </div>
  );
}

function MembershipDetails({ result }: { result: CustomAccessSimulation }) {
  return (
    <dl className="grid gap-1 sm:grid-cols-2">
      <dt>Saved type / company role</dt>
      <dd>
        {result.typeName ?? "None"} / {result.role}
      </dd>
      <dt>Assigned location ID</dt>
      <dd>{result.assignedLocationId ?? "No assigned location"}</dd>
      <dt>Membership delete flag</dt>
      <dd>{result.canDeleteRecords ? "On" : "Off"}</dd>
      <dt>Daybook edit days</dt>
      <dd>{result.daybookEditDays}</dd>
      {result.deletionDays !== undefined && (
        <>
          <dt>Custom deletion window</dt>
          <dd>{result.deletionDays === null ? "Unlimited" : result.deletionDays + " days"}</dd>
        </>
      )}
      {result.financialFields !== undefined && (
        <>
          <dt>Selected financial field grants</dt>
          <dd>{result.financialFields.join(", ") || "None"}</dd>
        </>
      )}
    </dl>
  );
}

function SavedPageAccess({ pages }: { pages: NonNullable<CustomAccessSimulation["pages"]> }) {
  return (
    <details className="rounded border p-2">
      <summary>Saved page and app access</summary>
      <dl className="space-y-1 break-words">
        <dt>ERP app / page keys</dt>
        <dd>{pages.hasErpAccess ? pages.erpPageKeys.join(", ") || "None" : "App disabled"}</dd>
        <dt>Factory app / page keys</dt>
        <dd>
          {!pages.hasFactoryAccess
            ? "App disabled"
            : pages.factoryFullAccess
              ? "Existing full page-list access (role guards still apply)"
              : pages.factoryPageKeys.join(", ") || "None"}
        </dd>
        <dt>Custom route restrictions</dt>
        <dd>{pages.routePaths === undefined ? "Existing route behavior" : pages.routePaths.join(", ") || "None"}</dd>
      </dl>
    </details>
  );
}
