import { ErrorText } from "@/components/error-help/ErrorText";
import { API } from "@/lib/api/endpoints";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { customPermissions, customTypeError, type CustomUserType, type TypeEditorData } from "@shared/customUserTypes";

import { duplicateCustomType } from "@shared/customTypeEditorTools";
import { BulkPermissionButtons } from "./BulkPermissionButtons";
import { CustomDataReadEditor } from "./CustomDataReadEditor";
import { CustomRoutePageEditor } from "./CustomRoutePageEditor";
import { CustomPageCoverage } from "./CustomPageCoverage";
import { CustomTypeHistory } from "./CustomTypeHistory";
import { CustomTypeStart } from "./CustomTypeStart";
import { CustomTypeMemberPreview } from "./CustomTypeMemberPreview";
import { CustomTypePreview } from "./CustomTypePreview";
import { CustomFactoryPageEditor } from "./CustomFactoryPageEditor";
import { CustomPageActionMatrix } from "./CustomPageActionMatrix";
import { CustomBusinessActionsEditor } from "./CustomBusinessActionsEditor";
import { settingsUsersText } from "@/i18n/catalog/settings-users";

const endpoint = API.user.rolePermissions.path;

function toggle<T>(items: T[], item: T) {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
}

export function CustomUserTypes() {
  const { selectedCompany } = useCompany();
  return selectedCompany ? <TypePanel key={selectedCompany.id} companyId={selectedCompany.id} /> : null;
}

function useTypeText() {
  const language = useApplicationLanguageCode();
  return (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
}

function useTypeEditor(companyId: number) {
  const [draft, setDraft] = useState<{ entry: CustomUserType; revision: number } | null>(null);
  const queryClient = useQueryClient();
  const query = useQuery<TypeEditorData>({
    queryKey: [endpoint, "customTypes", companyId],
    queryFn: async () => {
      const response = await apiRequest("GET", endpoint + "?view=customTypes&companyId=" + companyId);
      const result: TypeEditorData = await response.json();
      if (
        result?.companyId !== companyId ||
        !Number.isSafeInteger(result.revision) ||
        !Array.isArray(result.types) ||
        !Array.isArray(result.people)
      ) {
        throw new Error(settingsUsersText("settings-users.invalidCustomUserType"));
      }
      return result;
    },
  });
  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      await apiRequest("PUT", endpoint, { customType: { companyId, ...draft, remove } });
    },
    onSuccess: async () => {
      setDraft(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [endpoint] }),
        queryClient.invalidateQueries({ queryKey: [API.factory.myAccess.path] }),
        queryClient.invalidateQueries({
          predicate: (q) =>
            q.queryKey.some((key) => typeof key === "string" && key.startsWith(API.user.featureOverrides.path)),
        }),
      ]);
    },
  });
  const data = query.data;
  const edit = (entry: CustomUserType) => {
    save.reset();
    if (data) setDraft({ entry, revision: data.revision });
  };
  return { query, save, data, draft, setDraft, edit };
}

function TypePanel({ companyId }: { companyId: number }) {
  const tr = useTypeText();
  const { query, save, data, draft, setDraft, edit } = useTypeEditor(companyId);
  const exists = data?.types.find((type) => type.id === draft?.entry.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{tr("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">{tr("introduction")}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isLoading && <p>{tr("loading")}</p>}
        {query.isError && (
          <Button variant="outline" onClick={() => void query.refetch()}>
            {tr("retry")}
          </Button>
        )}
        {data && !draft && <TypeList data={data} edit={edit} pending={save.isPending} />}
        {draft && data && (
          <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
            <TypeFields data={data} entry={draft.entry} update={(entry) => setDraft({ ...draft, entry })} />
            <p className="text-sm">{tr("warning")}</p>
            {save.error && (
              <ErrorText role="alert" className="text-destructive">
                {save.error.message}
              </ErrorText>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={Boolean(customTypeError(data, draft.entry, new Set(data.people.map((person) => person.id))))}
                onClick={() => save.mutate(false)}
              >
                {save.isPending ? tr("saving") : tr("save")}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setDraft(null);
                  void query.refetch();
                }}
              >
                {tr("cancel")}
              </Button>
              {exists && !exists.members.length && !draft.entry.members.length && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive">{tr("delete")}</Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{tr("deletion")}</AlertDialogTitle>
                      <AlertDialogDescription>{exists.name}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{tr("cancel")}</AlertDialogCancel>
                      <AlertDialogAction onClick={() => save.mutate(true)}>{tr("delete")}</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </fieldset>
        )}
      </CardContent>
    </Card>
  );
}

function TypeList({
  data,
  edit,
  pending,
}: {
  data: TypeEditorData;
  edit: (entry: CustomUserType) => void;
  pending: boolean;
}) {
  const tr = useTypeText();
  return (
    <>
      {data.types.map((type) => (
        <div key={type.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
          <div className="min-w-0 break-words">
            <strong>{type.name}</strong> · {type.members.length} {tr("users")} · {type.grants.length}{" "}
            {tr("permissions")}
            <p className="text-sm text-muted-foreground">
              {data.people
                .filter((p) => type.members.includes(p.id))
                .map((p) => p.username)
                .join(", ")}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() =>
                edit(duplicateCustomType(type, crypto.randomUUID(), (tr("copyName") + " " + type.name).slice(0, 80)))
              }
            >
              {tr("duplicate")}
            </Button>
            <Button variant="outline" onClick={() => edit(type)}>
              {tr("edit")}
            </Button>
          </div>
        </div>
      ))}
      <CustomTypeStart edit={edit} pending={pending} />
      <CustomTypeHistory history={data.history} />
    </>
  );
}

interface FieldsProps {
  entry: CustomUserType;
  data: TypeEditorData;
  update: (entry: CustomUserType) => void;
}

function TypeFields({ entry, data, update }: FieldsProps) {
  const tr = useTypeText();
  const [search, setSearch] = useState("");
  const visible = customPermissions.filter((p) =>
    [p.group, p.label, p.type].join(" ").toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <>
      <label className="block">
        {tr("name")}
        <Input
          value={entry.name}
          maxLength={80}
          placeholder={tr("example")}
          onChange={(e) => update({ ...entry, name: e.target.value })}
        />
      </label>
      <Input
        aria-label={tr("find")}
        placeholder={tr("search")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <PermissionChecklist
        title={tr("pageAccess")}
        entries={visible.filter((permission) => ["page", "module", "tab"].includes(permission.type))}
        entry={entry}
        update={update}
      />
      <CustomFactoryPageEditor entry={entry} update={update} search={search} />
      <CustomRoutePageEditor entry={entry} update={update} search={search} />
      <CustomPageCoverage search={search} />
      <PermissionChecklist
        title={tr("actionAccess")}
        entries={visible.filter((permission) => ["action", "sensitive", "export"].includes(permission.type))}
        entry={entry}
        update={update}
      />
      <CustomBusinessActionsEditor entry={entry} update={update} search={search} />
      <CustomPageActionMatrix entry={entry} update={update} search={search} />
      <CustomDataReadEditor entry={entry} update={update} />
      <CustomTypePreview entry={entry} />
      <TypeMembers entry={entry} data={data} update={update} />
      <CustomTypeMemberPreview entry={entry} data={data} />
    </>
  );
}

function TypeMembers({ entry, data, update }: FieldsProps) {
  const tr = useTypeText();
  return (
    <fieldset>
      <legend className="font-medium">
        {tr("assigned")} ({entry.members.length})
      </legend>
      {!data.people.length && <p>{tr("noUsers")}</p>}
      <div className="grid max-h-48 gap-2 overflow-auto py-2 sm:grid-cols-2">
        {data.people.map((person) => {
          const other = data.types.find((t) => t.id !== entry.id && t.members.includes(person.id));
          return (
            <label key={person.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={!!other}
                checked={entry.members.includes(person.id)}
                onChange={() => update({ ...entry, members: toggle(entry.members, person.id) })}
              />
              {person.username}
              {other && " · " + other.name}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function PermissionChecklist({
  title,
  entries,
  entry,
  update,
}: {
  title: string;
  entries: typeof customPermissions;
  entry: CustomUserType;
  update: FieldsProps["update"];
}) {
  const tr = useTypeText();
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{title}</strong>
        <BulkPermissionButtons
          keys={entries.map((p) => p.key)}
          current={entry.grants}
          update={(grants) => update({ ...entry, grants })}
        />
      </div>
      <div className="max-h-72 overflow-auto rounded border p-3">
        {!entries.length && <p>{tr("noPermissions")}</p>}
        {[...new Set(entries.map((permission) => permission.group))].map((group) => (
          <fieldset key={group} className="mb-3 grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 font-medium">{group}</legend>
            {entries
              .filter((permission) => permission.group === group)
              .map((permission) => (
                <label key={permission.key} className="flex items-center gap-2 text-sm" title={permission.description}>
                  <input
                    type="checkbox"
                    checked={entry.grants.includes(permission.key)}
                    onChange={() => update({ ...entry, grants: toggle(entry.grants, permission.key) })}
                  />
                  {permission.label}
                </label>
              ))}
          </fieldset>
        ))}
      </div>
    </section>
  );
}
