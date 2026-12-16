// Extracted from ./ProformaProgressPanel.tsx
import { Layers3, PackageCheck, Scale } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { formatNumber } from "../shared/customerLoadingFormat";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";

export function LoadedBalesSummary({ model }: { model: FactoryContainerLoadingScanModel }) {
  if (model.orderedGroups.length === 0) return null;

  return (
    <div className="border-t px-4 py-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {model.tr("loadedByArticle")}
      </p>
      <DataTable
        maxHeight="190px"
        wrapperClassName="rounded-xl"
        columns={[
          {
            id: "article",
            header: model.tr("article"),
            className: "font-mono text-xs",
            cell: (group) => group.articleCode,
          },
          {
            id: "product",
            header: model.tr("product"),
            className: "max-w-[150px] truncate text-xs",
            cell: (group) => group.baleName,
          },
          {
            id: "qty",
            header: model.tr("qty"),
            align: "end",
            className: "font-mono text-xs",
            cell: (group) => group.bales.length,
          },
          {
            id: "weight",
            header: model.tr("weight"),
            align: "end",
            className: "font-mono text-xs",
            cell: (group) => `${formatNumber(group.totalWeight, 2)} ${model.tr("kgUnit")}`,
          },
        ]}
        rows={model.orderedGroups}
        rowKey={(group) => group.articleCode}
        rowProps={(group) => ({ "data-testid": `row-loaded-summary-${group.articleCode}` })}
      />
    </div>
  );
}

export function OrderSummaryCard({ model }: { model: FactoryContainerLoadingScanModel }) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-background/90 shadow-xs">
      <div className="border-b px-4 py-3 sm:px-5">
        <h3 className="text-sm font-semibold sm:text-base">{model.tr("orderSummary")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{model.tr("notLinkedProforma")}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 p-4">
        <div className="rounded-xl border bg-muted/20 p-3 text-center">
          <PackageCheck className="mx-auto mb-1.5 h-4 w-4 text-muted-foreground" />
          <div className="font-mono text-base font-semibold" data-testid="text-total-bales">
            {model.bales.length}
          </div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("bales")}</div>
        </div>
        <div className="rounded-xl border bg-muted/20 p-3 text-center">
          <Scale className="mx-auto mb-1.5 h-4 w-4 text-muted-foreground" />
          <div className="font-mono text-base font-semibold" data-testid="text-total-weight">
            {formatNumber(model.totalWeight, 2)}
          </div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("kgUnit")}</div>
        </div>
        <div className="rounded-xl border bg-muted/20 p-3 text-center">
          <Layers3 className="mx-auto mb-1.5 h-4 w-4 text-muted-foreground" />
          <div className="font-mono text-base font-semibold" data-testid="text-article-groups">
            {Object.keys(model.groupedBalesMap).length}
          </div>
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{model.tr("articles")}</div>
        </div>
      </div>
    </div>
  );
}
