import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { customPermissions, type CustomUserType, type TypeEditorData } from "@shared/customUserTypes";
import { CustomEmployeeAccessSimulation } from "./CustomEmployeeAccessSimulation";
import type { IndividualAccessResponse } from "./useIndividualAccessState";

/** Reads the server's existing effective-access response, without impersonation or writes. */
export function CustomTypeMemberPreview({ entry, data }: { entry: CustomUserType; data: TypeEditorData }) {
  const [selected, setSelected] = useState("");
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  const members = data.people.filter((person) => entry.members.includes(person.id) && person.userId);
  const person = members.find((member) => member.userId === selected);
  const path = "/api/user-feature-overrides/" + encodeURIComponent(person?.userId ?? "");
  const query = useQuery<IndividualAccessResponse>({
    queryKey: companyQueryKey(path, data.companyId),
    enabled: Boolean(person),
    retry: false,
    queryFn: async () => {
      const response = await apiRequest("GET", path);
      const result: IndividualAccessResponse = await response.json();
      if (result.companyId !== data.companyId || result.userId !== person?.userId)
        throw new Error("Company or member changed.");
      return result;
    },
  });
  if (!members.length) return null;
  return (
    <details className="rounded border p-3">
      <summary className="cursor-pointer font-medium">{tr("memberPreview")}</summary>
      <p className="py-2 text-sm text-muted-foreground">{tr("memberPreviewHint")}</p>
      <select
        className="w-full rounded border bg-background p-2"
        aria-label={tr("pickEmployee")}
        value={person?.userId ?? ""}
        onChange={(event) => setSelected(event.target.value)}
      >
        <option value="">{tr("pickEmployee")}</option>
        {members.map((member) => (
          <option key={member.id} value={member.userId}>
            {member.username}
          </option>
        ))}
      </select>
      {person && query.isLoading && <p>{tr("loading")}</p>}
      {person && query.isError && <p role="alert">{tr("retry")}</p>}
      {person && query.data && <MemberPermissionRows current={query.data.effectiveAllowed} entry={entry} />}
      <MemberSimulation companyId={data.companyId} userId={person?.userId} />
    </details>
  );
}

function MemberSimulation({ companyId, userId }: { companyId: number; userId?: string }) {
  return userId ? (
    <CustomEmployeeAccessSimulation key={companyId + ":" + userId} companyId={companyId} userId={userId} />
  ) : null;
}

function MemberPermissionRows({ current, entry }: { current: Record<string, boolean>; entry: CustomUserType }) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  return (
    <div className="max-h-72 overflow-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th>{tr("permissions")}</th>
            <th>{tr("currentAccess")}</th>
            <th>{tr("draftAccess")}</th>
          </tr>
        </thead>
        <tbody>
          {customPermissions.map((permission) => (
            <tr key={permission.key} className="border-t">
              <td>{permission.label}</td>
              <td>{current[permission.key] ? tr("configuredAllowed") : tr("configuredDenied")}</td>
              <td>{entry.grants.includes(permission.key) ? tr("configuredAllowed") : tr("configuredDenied")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
