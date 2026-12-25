import { formatTrackingDay } from "@/lib/format/dates";
import { formatFixed } from "@/lib/format";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useState } from "react";
import { parseNum, TRANSPORTER_OPTIONS, EnrichedContainerRow, trackingFieldLabel } from "./gitContainerTypes";
import { useCancelOnEscape, useInlinePatch } from "./InlineCellsParts";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";
export { useInlinePatch, InlineTextCell, InlineBoolCell } from "./InlineCellsParts";

export function EtaCell({ container }: { container: EnrichedContainerRow }) {
  const { t: mt } = useModuleTranslation(gitContainersCatalog);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(container.eta ?? "");

  const mutation = useInlinePatch(container.id);
  useCancelOnEscape(editing, () => setEditing(false));

  function save() {
    const eta = value || null;
    mutation.mutate({ eta, etaSource: eta ? "manual" : undefined }, { onSuccess: () => setEditing(false) });
  }

  if (editing) {
    return (
      <input
        type="date"
        aria-label="ETA"
        value={value}
        autoFocus
        data-testid={`input-eta-inline-${container.id}`}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        onClick={(e) => e.stopPropagation()}
        className="w-[128px] h-8 rounded-md border border-input bg-background px-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-ring"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setValue(container.eta ?? "");
        setEditing(true);
      }}
      title={mt("git-containers.clickSetEditEta")}
      data-testid={`text-eta-${container.id}`}
      className="cursor-text underline decoration-dashed underline-offset-2 decoration-muted-foreground/40 text-start"
    >
      {container.eta ? (
        formatTrackingDay(container.eta)
      ) : (
        <span className="text-muted-foreground/50 text-xs no-underline">{mt("git-containers.setEta")}</span>
      )}
    </button>
  );
}

export function InlineDateCell({ id, field, value }: { id: number; field: string; value: string | null | undefined }) {
  const { t: mt } = useModuleTranslation(gitContainersCatalog);
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value ?? "");
  const mutation = useInlinePatch(id);
  useCancelOnEscape(editing, () => setEditing(false));
  function save() {
    mutation.mutate({ [field]: val || null });
    setEditing(false);
  }
  if (editing)
    return (
      <input
        type="date"
        aria-label={trackingFieldLabel(field)}
        autoFocus
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        onClick={(e) => e.stopPropagation()}
        className="w-[128px] h-7 rounded-md border border-input bg-background px-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-ring"
      />
    );
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setVal(value ?? "");
        setEditing(true);
      }}
      title={mt("git-containers.clickEdit")}
      className="cursor-text underline decoration-dashed underline-offset-2 decoration-muted-foreground/40 text-start"
    >
      {value ? formatTrackingDay(value) : <span className="text-muted-foreground/50 text-xs">—</span>}
    </button>
  );
}

export function InlineNumberCell({
  id,
  field,
  value,
  prefix = "$",
  width,
}: {
  id: number;
  field: string;
  value: string | null | undefined;
  prefix?: string;
  width?: string;
}) {
  const { t: mt } = useModuleTranslation(gitContainersCatalog);
  const displayAmount = useDisplayUsdFormatter();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value ?? "");
  const mutation = useInlinePatch(id);
  useCancelOnEscape(editing, () => setEditing(false));
  function save() {
    mutation.mutate({ [field]: val || null });
    setEditing(false);
  }
  if (editing)
    return (
      <input
        type="number"
        aria-label={trackingFieldLabel(field)}
        autoFocus
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        onClick={(e) => e.stopPropagation()}
        style={{ width: width ?? "80px" }}
        className="h-7 rounded-md border border-input bg-background px-2 text-xs text-end focus:outline-hidden focus:ring-1 focus:ring-ring"
      />
    );
  const num = parseNum(value);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setVal(value ?? "");
        setEditing(true);
      }}
      title={prefix === "$" ? mt("git-containers.clickEditBookedUsd") : mt("git-containers.clickEdit")}
      className="cursor-text underline decoration-dashed underline-offset-2 decoration-muted-foreground/40 text-start"
    >
      {num > 0 ? (
        prefix === "$" ? (
          displayAmount(num, 0)
        ) : (
          `${prefix}${formatFixed(num, 0)}`
        )
      ) : (
        <span className="text-muted-foreground/50 text-xs">—</span>
      )}
    </button>
  );
}

export function InlineTransporterCell({ id, value }: { id: number; value: string | null | undefined }) {
  const { t: mt } = useModuleTranslation(gitContainersCatalog);
  const [editing, setEditing] = useState(false);
  const mutation = useInlinePatch(id);
  function save(v: string) {
    mutation.mutate({ transporter: v || null });
    setEditing(false);
  }
  if (editing)
    return (
      <select
        aria-label={mt("git-containers.transporter")}
        autoFocus
        value={value ?? ""}
        onChange={(e) => save(e.target.value)}
        onBlur={() => setEditing(false)}
        onClick={(e) => e.stopPropagation()}
        className="h-7 rounded-md border border-input bg-background px-1.5 text-xs focus:outline-hidden focus:ring-1 focus:ring-ring"
      >
        <option value="">—</option>
        {TRANSPORTER_OPTIONS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    );
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      title={mt("git-containers.clickChange")}
      className="cursor-pointer underline decoration-dashed underline-offset-2 decoration-muted-foreground/40 text-start"
    >
      {value || <span className="text-muted-foreground/50 text-xs">—</span>}
    </button>
  );
}

export function SummaryCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  accent?: string;
}) {
  const tone =
    label === "Delayed" || label === "Offload Overdue"
      ? "destructive"
      : label === "Container Cost"
        ? "success"
        : ["Transport", "Duty"].includes(label)
          ? "warning"
          : label === "At Sea / OTW" || label === "In Transit"
            ? "info"
            : "primary";
  return <StatCard compact title={label} value={value} icon={icon} tone={tone} />;
}
