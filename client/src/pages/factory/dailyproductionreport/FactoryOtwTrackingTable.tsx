import { otwCostColumns, type OtwRow } from "./OtwCostCells";
// Extracted from ./FactoryOtwTrackingTab.tsx
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Radio, Pencil, Copy, LayoutList, FileCheck2 } from "lucide-react";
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
import { sumRows } from "@/lib/sumRows";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { DelayBadge } from "./OtwDelayBadge";

type Translate = typeof factoryProductionText;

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
        <DataTable
          columns={[
            ...identityColumns(m, t),
            ...otwCostColumns(t, m.detailedView),
            ...progressColumns(m, t),
            actionsColumn(m, t, onEdit),
          ]}
          rows={m.filtered}
          rowKey={(c) => c.id}
          rowProps={(c) => ({
            className: cn(
              "border-b border-border/45 transition-colors hover:bg-brand/[0.035]/[0.07]",
              isOverdue(c) && "border-s-2 border-s-destructive-soft-border"
            ),
            "data-testid": "row-otw-container-" + c.id,
          })}
          className="text-xs whitespace-nowrap"
        />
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

function identityColumns(m: FactoryOtwTrackingTabModel, t: Translate): DataTableColumn<OtwRow>[] {
  return [
    {
      id: "number",
      header: "#",
      width: "2.5rem",
      phone: "hidden",
      className: "py-3 text-muted-foreground",
      cell: (_c, idx) => idx + 1,
    },
    {
      id: "container",
      header: t("factory-production.container"),
      phone: "title",
      className: "py-3 font-mono font-semibold text-foreground",
      cell: (c) => {
        if (c.containerNumber)
          return (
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
          );
        return "—";
      },
    },
    {
      id: "supplier",
      header: t("factory-production.supplier"),
      className: "py-3 font-medium text-foreground/85",
      cell: (c) => c.supplierName || "—",
    },
    {
      id: "eta",
      header: "ETA",
      className: "py-3",
      cell: (c) => (
        <EtaCell
          containerId={c.id}
          arrivalDate={c.arrivalDate}
          overdue={isOverdue(c)}
          onSave={m.saveEta}
          readOnly={!m.recordChanges.allowed}
        />
      ),
    },
  ];
}

function progressColumns(m: FactoryOtwTrackingTabModel, t: Translate): DataTableColumn<OtwRow>[] {
  return [
    {
      id: "weight",
      header: t("factory-production.weightKg"),
      numeric: true,
      className: "py-3 text-foreground/80",
      cell: (c) => (c.totalKg ? formatNumber(Number(c.totalKg), { maximumFractionDigits: 0 }) : "—"),
      total: (rows) =>
        formatNumber(
          sumRows(rows, (container) => container.totalKg),
          { maximumFractionDigits: 0 }
        ),
    },
    {
      id: "delayed",
      header: t("factory-production.delayed"),
      className: "py-3",
      cell: (c) => <DelayBadge delayDays={calcDelayDays(c)} arrivalDate={c.arrivalDate} />,
    },
    {
      id: "docs",
      header: t("factory-production.docs2"),
      align: "center",
      className: "py-3",
      cell: (c) => (
        <Checkbox
          checked={!!c.otwDocsReceived}
          onCheckedChange={voidAsync((v) => m.toggleDoc(c.id, !!v))}
          disabled={!m.recordChanges.allowed}
          data-testid={"checkbox-docs-" + c.id}
          aria-label={t("factory-production.docsReceivedFor", {
            containerNumber: String(c.containerNumber || t("factory-production.container2")),
          })}
        />
      ),
    },
    {
      id: "notes",
      header: t("factory-production.notes"),
      headerClassName: "min-w-[150px]",
      className: "py-3",
      cell: (c) => (
        <NotesCell
          containerId={c.id}
          note={c.otwNote ?? ""}
          onSave={voidAsync(m.saveNote)}
          readOnly={!m.recordChanges.allowed}
        />
      ),
    },
  ];
}

function actionsColumn(
  m: FactoryOtwTrackingTabModel,
  t: Translate,
  onEdit: OtwTrackingTabProps["onEdit"]
): DataTableColumn<OtwRow> {
  return {
    id: "actions",
    header: t("factory-production.actions"),
    width: "5rem",
    align: "end",
    phone: "actions",
    className: "py-3",
    cell: (c) => (
      <div className="flex items-center justify-end gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          title={t("factory-production.copyContainerNumber")}
          aria-label={t("factory-production.copyNumber", { containerNumber: String(c.containerNumber || "") })}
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
    ),
  };
}

function OnTime2Section({ m }: { m: FactoryOtwTrackingTabModel }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <OfActiveContainersSection m={m} />
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" />
          {tNode("factory-production.onTime2", { onTime: m.onTime })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-destructive" />
          {tNode("factory-production.overdue2", { delayed: m.delayed })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-warning" />
          {tNode("factory-production.noEta", { missingEta: m.missingEta })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <FileCheck2 className="h-3.5 w-3.5 text-brand-soft-foreground" />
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
