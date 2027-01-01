import { currencySymbol } from "@shared/currencyCatalog";
import { useState, useEffect, useRef } from "react";
import { StickyNote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { OTW_NOTES_KEY, otwFmtCcy, getContainerStatusLabel } from "./otwHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

export function OtwCurrencyInline({ amounts }: { amounts: Record<string, number> }) {
  const entries = Object.entries(amounts).filter(([, v]) => v > 0);
  if (entries.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-col items-end gap-0.5">
      {entries.map(([ccy, amt]) => (
        <span key={ccy} className="font-mono text-base font-semibold whitespace-nowrap">
          {otwFmtCcy(currencySymbol(ccy), amt)}
        </span>
      ))}
    </span>
  );
}

export function OtwNotes() {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const [value, setValue] = useState(() => localStorage.getItem(OTW_NOTES_KEY) ?? "");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setValue(e.target.value);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      localStorage.setItem(OTW_NOTES_KEY, e.target.value);
    }, 600);
  }

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    []
  );

  return (
    <section
      className="overflow-hidden rounded-2xl border border-border/70 bg-card/90 shadow-sm"
      aria-label={t("factory-containers.containerNotes")}
    >
      <div className="flex items-center gap-3 border-b border-border/60 bg-brand/5 px-4 py-3 sm:px-5">
        <span className="flex size-8 items-center justify-center rounded-lg bg-brand/10 text-brand-soft-foreground">
          <StickyNote className="h-4 w-4" />
        </span>
        <span className="text-sm font-semibold tracking-tight">{t("factory-containers.notes")}</span>
        <span className="ms-auto text-xs text-muted-foreground">{t("factory-containers.autoSaved")}</span>
      </div>
      <div className="p-3 sm:p-4">
        <Textarea
          value={value}
          onChange={handleChange}
          placeholder={t("factory-containers.writeAnythingHere")}
          aria-label={t("factory-containers.containerNotes")}
          className="min-h-[96px] resize-y rounded-xl border border-border/60 bg-muted/20 px-4 py-3 text-sm shadow-inner focus-visible:border-brand/40 focus-visible:ring-2 focus-visible:ring-brand/20"
          data-testid="textarea-otw-notes"
        />
      </div>
    </section>
  );
}

export function ContainerStatusBadge({ status }: { status: string }) {
  const label = getContainerStatusLabel(status);
  if (status === "OFFLOADED") {
    return (
      <Badge className="text-xs bg-success-soft text-success-soft-foreground border-success-soft-border">{label}</Badge>
    );
  }
  if (status === "PARTIALLY_RECEIVED") {
    return (
      <Badge className="text-xs bg-warning-soft text-warning-soft-foreground border-warning-soft-border">{label}</Badge>
    );
  }
  if (status === "IN_TRANSIT") {
    return (
      <Badge variant="info" className="text-xs">
        {label}
      </Badge>
    );
  }
  if (status === "ARRIVED") {
    return (
      <Badge variant="info" className="text-xs">
        {label}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-xs">
      {label}
    </Badge>
  );
}
