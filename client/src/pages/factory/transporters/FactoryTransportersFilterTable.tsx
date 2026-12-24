import { formatUsdOrZero } from "@/lib/moneyDisplay";
import type { ReactNode } from "react";
import { activationProps } from "@/lib/keyboardActivation";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import {
  transporterFields,
  transporterKinds,
  transporterLabels,
  type TransporterDirectoryRow,
  type TransporterField,
} from "./factoryTransporterFilterModel";

export function FactoryTransportersFilterTable({
  rows,
  renderFilter,
  onSelect,
}: {
  rows: readonly TransporterDirectoryRow[];
  renderFilter: (field: TransporterField, surface: "desktop" | "mobile") => ReactNode;
  onSelect: (id: number) => void;
}) {
  const mobileCards = useMobileCardTable();
  return (
    <>
      {mobileCards.cards && (
        <div
          className="flex min-w-0 flex-wrap gap-2 border-b bg-muted/20 p-3"
          role="region"
          aria-label="Transporter column filters"
        >
          {transporterFields.map((field) => (
            <span key={field}>{renderFilter(field, "mobile")}</span>
          ))}
        </div>
      )}
      <div className="min-w-0 overflow-x-auto" role="region" aria-label="Transporter directory" tabIndex={0}>
        <table {...mobileCards.tableProps} className="w-full text-sm">
          <thead className="sticky top-0 z-30 bg-muted">
            <tr className="border-b text-start text-muted-foreground">
              {transporterFields.map((field) => (
                <th
                  key={field}
                  scope="col"
                  data-label={transporterLabels[field]}
                  className={`px-4 py-3 font-medium ${transporterKinds[field] === "number" ? "text-end" : ""}`}
                >
                  {mobileCards.cards ? transporterLabels[field] : renderFilter(field, "desktop")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={transporterFields.length} className="p-6 text-center text-muted-foreground">
                  No transporters match these filters.
                </td>
              </tr>
            )}
            {rows.map((t) => (
              <tr
                key={t.id}
                className="border-b hover-elevate cursor-pointer"
                {...activationProps(() => onSelect(t.id), { role: null })}
                data-testid={`row-transporter-${t.id}`}
              >
                <td data-mobile-cell="title" className="px-4 py-3 font-semibold [overflow-wrap:anywhere]">
                  {t.name}
                </td>
                <td data-mobile-cell="wide" className="px-4 py-3 text-muted-foreground [overflow-wrap:anywhere]">
                  {t.phone || "—"}
                </td>
                <td data-mobile-cell="field" className="px-4 py-3 text-end tabular-nums">
                  {formatUsdOrZero(t.totalCharged)}
                </td>
                <td
                  className={`px-4 py-3 text-end tabular-nums ${t.totalPaid > 0 ? "text-success-soft-foreground" : ""}`}
                >
                  {formatUsdOrZero(t.totalPaid)}
                </td>
                <td
                  className={`px-4 py-3 text-end tabular-nums font-medium ${t.outstanding > 0 ? "text-destructive-soft-foreground" : t.outstanding < 0 ? "text-success-soft-foreground" : ""}`}
                >
                  {formatUsdOrZero(t.outstanding)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
