import { API } from "@/lib/api/endpoints";
import { DataTable } from "@/components/ui/data-table";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { customPermissions, type CustomUserType, type TypeEditorData } from "@shared/customUserTypes";
import { CustomEmployeeAccessSimulation } from "./CustomEmployeeAccessSimulation";
import type { IndividualAccessResponse } from "./useIndividualAccessState";
import { settingsUsersText } from "@/i18n/catalog/settings-users";

/** Reads the server's existing effective-access response, without impersonation or writes. */
export function CustomTypeMemberPreview({ entry, data }: { entry: CustomUserType; data: TypeEditorData }) {
  const [selected, setSelected] = useState("");
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  const members = data.people.filter((person) => entry.members.includes(person.id) && person.userId);
  const person = members.find((member) => member.userId === selected);
  const path = API.user.featureOverrides.path + "/" + encodeURIComponent(person?.userId ?? "");
  const query = useQuery<IndividualAccessResponse>({
    queryKey: companyQueryKey(path, data.companyId),
    enabled: Boolean(person),
    retry: false,
    queryFn: async () => {
      const response = await apiRequest("GET", path);
      const result: IndividualAccessResponse = await response.json();
      if (result.companyId !== data.companyId || result.userId !== person?.userId)
        throw new Error(settingsUsersText("settings-users.companyOrMemberChanged"));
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
    <DataTable
      rows={customPermissions}
      rowKey={(permission) => permission.key}
      mobileLayout="scroll"
      maxHeight="18rem"
      columns={[
        { id: "permission", header: tr("permissions"), value: (permission) => permission.label },
        {
          id: "current",
          header: tr("currentAccess"),
          cell: (permission) => (current[permission.key] ? tr("configuredAllowed") : tr("configuredDenied")),
        },
        {
          id: "draft",
          header: tr("draftAccess"),
          cell: (permission) =>
            entry.grants.includes(permission.key) ? tr("configuredAllowed") : tr("configuredDenied"),
        },
      ]}
    />
  );
}
