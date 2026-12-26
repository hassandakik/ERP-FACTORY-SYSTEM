import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { ChevronDown, ChevronRight, Loader2, UserCog } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IndividualAccessRows } from "./IndividualAccessRows";
import { useIndividualAccessState, type IndividualAccessState, type TypeFilter } from "./useIndividualAccessState";

const TYPE_FILTERS: ReadonlyArray<{ value: TypeFilter; key: Parameters<IndividualAccessState["tr"]>[0] }> = [
  { value: "all", key: "typeAll" },
  { value: "module", key: "typeModule" },
  { value: "page", key: "typePage" },
  { value: "tab", key: "typeTab" },
  { value: "action", key: "typeAction" },
  { value: "sensitive", key: "typeSensitive" },
  { value: "export", key: "typeExport" },
];

const INELIGIBLE_TEXT = { system_role: "systemRole", pos_role: "posRole", unknown_role: "unknownRole" } as const;

function IndividualAccessFilters({ state }: { state: IndividualAccessState }) {
  const { tr } = state;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={state.search}
        onChange={(event) => state.setSearch(event.target.value)}
        placeholder={tr("search")}
        aria-label={tr("search")}
        className="w-full"
        data-testid="input-individual-access-search"
      />
      <Select value={state.typeFilter} onValueChange={(value) => state.setTypeFilter(value as TypeFilter)}>
        <SelectTrigger className="w-44" aria-label={tr("typeAll")} data-testid="select-individual-access-type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {TYPE_FILTERS.map((filter) => (
            <SelectItem key={filter.value} value={filter.value}>
              {tr(filter.key)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <label className="flex items-center gap-2 whitespace-nowrap text-sm">
        <Checkbox
          checked={state.onlyChanged}
          onCheckedChange={(checked) => state.setOnlyChanged(checked === true)}
          data-testid="checkbox-individual-access-only-changed"
        />
        {tr("onlyChanged")}
      </label>
    </div>
  );
}

function IndividualAccessActions({ state }: { state: IndividualAccessState }) {
  const { tr } = state;
  const busy = state.save.isPending;
  return (
    <div className="space-y-2 border-t pt-3">
      <Input
        value={state.reason}
        onChange={(event) => state.setReason(event.target.value)}
        placeholder={tr("reason")}
        aria-label={tr("reason")}
        maxLength={500}
        data-testid="input-individual-access-reason"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => state.save.mutate()}
          disabled={state.changeCount === 0 || busy}
          data-testid="button-save-individual-access"
        >
          {busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
          {busy ? tr("saving") : tr("save")}
        </Button>
        <Button
          variant="outline"
          onClick={state.discard}
          disabled={state.changeCount === 0 || busy}
          data-testid="button-discard-individual-access"
        >
          {tr("discard")}
        </Button>
        <Button
          variant="ghost"
          onClick={state.clearAll}
          disabled={busy || state.rows.every((row) => row.choice === "inherit")}
          data-testid="button-clear-individual-access"
        >
          {tr("clearAll")}
        </Button>
        {state.changeCount > 0 && (
          <span className="text-xs text-warning-soft-foreground" role="status">
            {state.changeCount} {tr("unsaved")}
          </span>
        )}
      </div>
    </div>
  );
}

function IndividualAccessEditor({ state }: { state: IndividualAccessState }) {
  return (
    <div className="space-y-3">
      <IndividualAccessFilters state={state} />
      <IndividualAccessRows state={state} />
      {state.editable && <IndividualAccessActions state={state} />}
    </div>
  );
}

function IndividualAccessBody({ state }: { state: IndividualAccessState }) {
  const { tr, query, data } = state;
  if (query.isLoading) return <p className="text-sm text-muted-foreground">{tr("loading")}</p>;
  if (query.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {tr("loadFailed")}
        <ErrorHelpButton />
      </p>
    );
  }
  if (!data) return <p className="text-sm text-muted-foreground">{tr("notMember")}</p>;
  if (!data.eligible) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="individual-access-ineligible">
        {tr(INELIGIBLE_TEXT[data.ineligibleReason ?? "unknown_role"])}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {tr("intro")} {tr("companyNote")}
      </p>
      <p className="text-sm">
        {tr("role")}: <strong>{data.role}</strong>
      </p>
      {data.customType && (
        <p>
          {tr("managedByType")} · <strong>{data.customType}</strong>
        </p>
      )}
      {data.self && (
        <p className="text-sm text-warning-soft-foreground" data-testid="individual-access-self">
          {tr("selfNote")}
        </p>
      )}
      <IndividualAccessEditor state={state} />
    </div>
  );
}

export function IndividualAccessCard({ userId }: { userId: string | undefined }) {
  const [open, setOpen] = useState(false);
  const state = useIndividualAccessState(userId);
  return (
    <Card data-testid="card-individual-access">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CardHeader className="pb-3">
          <CollapsibleTrigger className="w-full text-start" data-testid="button-toggle-individual-access">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <UserCog className="h-4 w-4" />
                {state.tr("title")}
                {state.activeCount > 0 && (
                  <Badge variant="secondary" className="ms-1 text-xs font-normal">
                    {state.activeCount} {state.tr("activeCount")}
                  </Badge>
                )}
              </CardTitle>
              <div className="text-muted-foreground">
                {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
              </div>
            </div>
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="pt-0">
            <IndividualAccessBody state={state} />
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
