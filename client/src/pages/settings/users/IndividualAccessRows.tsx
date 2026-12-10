import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { IndividualAccessRow, IndividualAccessState, IndividualChoice } from "./useIndividualAccessState";

const CHOICES: ReadonlyArray<{ value: IndividualChoice; key: "choiceInherit" | "choiceAllow" | "choiceDeny" }> = [
  { value: "inherit", key: "choiceInherit" },
  { value: "allow", key: "choiceAllow" },
  { value: "deny", key: "choiceDeny" },
];

function AccessBadge({ allowed, label, tr }: { allowed: boolean; label: string; tr: IndividualAccessState["tr"] }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[11px] font-normal",
        allowed ? "border-transparent bg-success-soft text-success-soft-foreground" : "text-muted-foreground"
      )}
    >
      {label}: {allowed ? tr("allowed") : tr("denied")}
    </Badge>
  );
}

function IndividualAccessRowView({ row, state }: { row: IndividualAccessRow; state: IndividualAccessState }) {
  const { tr, editable, setChoice, refusalText } = state;
  const testKey = row.entry.key;
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-md border p-2 sm:flex-row sm:items-center sm:justify-between",
        row.changed && "border-amber-400 bg-amber-50/50 dark:bg-amber-950/20"
      )}
      data-testid={`individual-access-row-${testKey}`}
    >
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium">{row.entry.label}</p>
        {row.entry.description && <p className="text-xs text-muted-foreground">{row.entry.description}</p>}
        <div className="flex flex-wrap gap-1">
          <AccessBadge allowed={row.roleAllowed} label={tr("roleGives")} tr={tr} />
          <AccessBadge allowed={row.nowAllowed} label={tr("now")} tr={tr} />
          {row.notApplied && (
            <Badge variant="secondary" className="text-[11px] font-normal">
              {tr("notApplied")}
            </Badge>
          )}
        </div>
      </div>
      <div role="radiogroup" aria-label={`${tr("choiceLabel")} ${row.entry.label}`} className="flex shrink-0 gap-1">
        {CHOICES.map((choice) => {
          const refused = choice.value === "allow" ? row.allowRefusal : null;
          const selected = row.choice === choice.value;
          return (
            <Button
              key={choice.value}
              type="button"
              size="sm"
              role="radio"
              aria-checked={selected}
              variant={selected ? (choice.value === "deny" ? "destructive" : "default") : "outline"}
              disabled={!editable || refused !== null || state.save.isPending}
              title={refused ? refusalText(refused) : undefined}
              onClick={() => setChoice(row.entry.key, choice.value)}
              data-testid={`individual-access-${choice.value}-${testKey}`}
            >
              {tr(choice.key)}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

export function IndividualAccessRows({ state }: { state: IndividualAccessState }) {
  const groups = new Map<string, IndividualAccessRow[]>();
  for (const row of state.visibleRows) {
    const list = groups.get(row.entry.group) ?? [];
    list.push(row);
    groups.set(row.entry.group, list);
  }
  if (groups.size === 0) {
    return <p className="text-sm text-muted-foreground">{state.tr("noMatches")}</p>;
  }
  return (
    <div className="max-h-[28rem] space-y-4 overflow-y-auto pr-1" data-testid="individual-access-rows">
      {[...groups].map(([group, rows]) => (
        <section key={group} className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group}</h4>
          {rows.map((row) => (
            <IndividualAccessRowView key={row.entry.key} row={row} state={state} />
          ))}
        </section>
      ))}
    </div>
  );
}
