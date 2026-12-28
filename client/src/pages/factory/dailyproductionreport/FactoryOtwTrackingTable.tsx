import { OtwCostCells } from "./OtwCostCells";
// Extracted from ./FactoryOtwTrackingTab.tsx
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Radio, Pencil, CheckCircle2, Clock, Copy, LayoutList, AlertTriangle, FileCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { calcDelayDays, isOverdue } from "../factoryotwtrackingtab/utils";
import { EtaCell } from "../factoryotwtrackingtab/components/EtaCell";
import { NotesCell } from "../factoryotwtrackingtab/components/NotesCell";
import type { OtwTrackingTabProps } from "../factoryotwtrackingtab/types";
import type { FactoryOtwTrackingTabModel } from "./FactoryOtwTrackingTabModel";
import { formatNumber } from "@/lib/format/numbers";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { TableTotals } from "@/components/ui/table-totals";
import { sumRows } from "@/lib/sumRows";

async function copyContainerNumber(
  containerNumber: string | null | undefined,
  toast: FactoryOtwTrackingTabModel["toast"]
) {
  if (!containerNumber) return;
  try {
    await navigator.clipboard.writeText(containerNumber);
    toast({ title: factoryProductionText("factory-production.containerNumberCopied") });
  } catch {
    toast({ title: factoryProductionText("factory-production.couldNotCopyContainer"), variant: "destructive" });
  }
}

export function FactoryOtwTrackingTable({
  m,
  onEdit,
}: {
  m: FactoryOtwTrackingTabModel;
  onEdit: OtwTrackingTabProps["onEdit"];
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <section
      aria-label={t("factory-production.otwContainerList")}
      className="min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm"
    >
      <OnTime2Section m={m} />
      {m.filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
          <Radio className="h-9 w-9 opacity-30" />
          <p className="text-sm">{t("factory-production.noContainersMatchYour")}</p>
          <Button variant="outline" size="sm" onClick={m.clearFilters}>
            {t("factory-production.clearFilters")}
          </Button>
        </div>
      ) : (
        <Table
          mobileLayout="cards"
          data-mobile-card-density="compact"
          className="text-xs whitespace-nowrap"
          wrapperClassName="overflow-x-auto"
        >
          <TableHeader className="sticky top-0 z-10">
            <TableRow className="bg-slate-100/90 hover:bg-slate-100/90 dark:bg-[hsl(var(--factory-hue)_49%_16%)] dark:hover:bg-[hsl(var(--factory-hue)_49%_16%)]">
              <TableHead className="w-10 font-semibold">#</TableHead>
              <TableHead className="font-semibold">{t("factory-production.container")}</TableHead>
              <TableHead className="font-semibold">{t("factory-production.supplier")}</TableHead>
              <TableHead className="font-semibold">ETA</TableHead>
              <TableHead className="text-end font-semibold">{t("factory-production.cost")}</TableHead>
              <TableHead className="text-end font-semibold">{t("factory-production.freight")}</TableHead>
              {m.detailedView && (
                <TableHead className="text-end font-semibold">{t("factory-production.commission")}</TableHead>
              )}
              {m.detailedView && (
                <TableHead className="text-end font-semibold">{t("factory-production.duty")}</TableHead>
              )}
              {m.detailedView && <TableHead className="font-semibold">{t("factory-production.location")}</TableHead>}
              <TableHead className="text-end font-semibold">{t("factory-production.weightKg")}</TableHead>
              <TableHead className="font-semibold">{t("factory-production.delayed")}</TableHead>
              <TableHead className="text-center font-semibold">{t("factory-production.docs2")}</TableHead>
              <TableHead className="min-w-[150px] font-semibold">{t("factory-production.notes")}</TableHead>
              <TableHead className="w-20 text-end font-semibold">{t("factory-production.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {m.filtered.map((c, idx) => {
              const delayDays = calcDelayDays(c);
              const overdue = isOverdue(c);
              return (
                <TableRow
                  key={c.id}
                  className={cn(
                    "border-b border-border/45 transition-colors hover:bg-blue-500/[0.035] dark:hover:bg-blue-400/[0.07]",
                    overdue && "border-s-2 border-s-destructive-soft-border"
                  )}
                  data-testid={"row-otw-container-" + c.id}
                >
                  <TableCell className="py-3 text-muted-foreground">{idx + 1}</TableCell>
                  <TableCell className="py-3 font-mono font-semibold text-foreground">
                    {c.containerNumber ? (
                      <button
                        type="button"
                        className="cursor-pointer rounded-sm hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        title={t("factory-production.copyContainerNumber")}
                        aria-label={t("factory-production.copyContainerNumber2", {
                          containerNumber: String(c.containerNumber),
                        })}
                        data-testid={"button-otw-copy-number-" + c.id}
                        onClick={voidAsync(() => copyContainerNumber(c.containerNumber, m.toast))}
                      >
                        {c.containerNumber}
                      </button>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="py-3 font-medium text-foreground/85">{c.supplierName || "—"}</TableCell>
                  <TableCell className="py-3" onClick={(e) => e.stopPropagation()}>
                    <EtaCell
                      containerId={c.id}
                      arrivalDate={c.arrivalDate}
                      overdue={overdue}
                      onSave={m.saveEta}
                      readOnly={!m.recordChanges.allowed}
                    />
                  </TableCell>
                  <OtwCostCells container={c} detailedView={m.detailedView} />
                  <TableCell className="py-3 text-end tabular-nums text-foreground/80">
                    {c.totalKg ? formatNumber(Number(c.totalKg), { maximumFractionDigits: 0 }) : "—"}
                  </TableCell>
                  <TableCell className="py-3">
                    <DelayBadge delayDays={delayDays} arrivalDate={c.arrivalDate} />
                  </TableCell>
                  <TableCell className="py-3 text-center" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={!!c.otwDocsReceived}
                      onCheckedChange={voidAsync((v) => m.toggleDoc(c.id, !!v))}
                      disabled={!m.recordChanges.allowed}
                      data-testid={"checkbox-docs-" + c.id}
                      aria-label={t("factory-production.docsReceivedFor", {
                        containerNumber: String(c.containerNumber || t("factory-production.container2")),
                      })}
                    />
                  </TableCell>
                  <TableCell className="py-3" onClick={(e) => e.stopPropagation()}>
                    <NotesCell
                      containerId={c.id}
                      note={c.otwNote ?? ""}
                      onSave={voidAsync(m.saveNote)}
                      readOnly={!m.recordChanges.allowed}
                    />
                  </TableCell>
                  <TableCell className="py-3 text-end" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title={t("factory-production.copyContainerNumber")}
                        aria-label={t("factory-production.copyNumber", {
                          containerNumber: String(c.containerNumber || ""),
                        })}
                        data-testid={"button-otw-copy-" + c.id}
                        disabled={!c.containerNumber}
                        onClick={voidAsync(() => copyContainerNumber(c.containerNumber, m.toast))}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                      {onEdit && m.recordChanges.allowed && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title={t("factory-production.editContainer")}
                          aria-label={t("factory-production.edit2", {
                            containerNumber: String(c.containerNumber || t("factory-production.container2")),
                          })}
                          onClick={() => onEdit(c)}
                          data-testid={"button-otw-edit-" + c.id}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <OtwWeightTotal m={m} />
        </Table>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-border/60 px-4 py-2.5 text-xs text-muted-foreground">
        <span>
          {tNode("factory-production.showingOfContainers", {
            count: m.filtered.length,
            count2: m.otwContainers.length,
          })}
        </span>
        {m.recordChanges.allowed && <span className="hidden sm:inline">{t("factory-production.clickAnEtaOr")}</span>}
      </div>
    </section>
  );
}

function OnTime2Section({ m }: { m: FactoryOtwTrackingTabModel }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <OfActiveContainersSection m={m} />
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          {tNode("factory-production.onTime2", { onTime: m.onTime })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-destructive" />
          {tNode("factory-production.overdue2", { delayed: m.delayed })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          {tNode("factory-production.noEta", { missingEta: m.missingEta })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <FileCheck2 className="h-3.5 w-3.5 text-blue-500" />
          {tNode("factory-production.docs", { docsReceived: m.docsReceived, count: m.filtered.length })}
        </span>
      </div>
      <Button
        variant={m.detailedView ? "secondary" : "outline"}
        size="sm"
        onClick={() => m.setDetailedView((v) => !v)}
        aria-pressed={m.detailedView}
        data-testid="button-otw-detailed-view"
      >
        <LayoutList className="me-1.5 h-4 w-4" />{" "}
        {m.detailedView ? t("factory-production.compactView") : t("factory-production.detailedView")}
      </Button>
    </div>
  );
}

function OfActiveContainersSection({ m }: { m: FactoryOtwTrackingTabModel }) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <span>
      {tNode("factory-production.ofActiveContainers", {
        count: <strong className="text-foreground">{m.filtered.length}</strong>,
        count2: m.otwContainers.length,
      })}
    </span>
  );
}

function DelayBadge({ delayDays, arrivalDate }: { delayDays: number; arrivalDate: string | null | undefined }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return delayDays > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-lg bg-destructive-soft px-2 py-1 font-semibold text-destructive-soft-foreground">
      <Clock className="h-3 w-3" />
      {delayDays}d
    </span>
  ) : arrivalDate ? (
    <span className="inline-flex items-center gap-1 rounded-lg bg-success-soft px-2 py-1 font-medium text-success-soft-foreground">
      <CheckCircle2 className="h-3 w-3" />
      {t("factory-production.onTime")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-lg bg-warning-soft px-2 py-1 text-warning-soft-foreground">
      <AlertTriangle className="h-3 w-3" />
      {t("factory-production.noEta2")}
    </span>
  );
}

/** Cost and freight stay out of the total: each container keeps its own currency. */
function OtwWeightTotal({ m }: { m: FactoryOtwTrackingTabModel }) {
  const weight = sumRows(m.filtered, (container) => container.totalKg);
  return (
    <TableTotals
      labelSpan={m.detailedView ? 9 : 6}
      totals={[formatNumber(weight, { maximumFractionDigits: 0 })]}
      trailing={4}
    />
  );
}
