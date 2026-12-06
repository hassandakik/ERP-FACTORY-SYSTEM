import type { ReactNode } from "react";
import { activationProps } from "@/lib/keyboardActivation";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { fmtUsd } from "./FactoryTransportersPaymentDialog";
import {
  transporterFields,
  transporterKinds,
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
        <div className="flex flex-wrap gap-1 border-b p-2" aria-label="Transporter column filters">
          {transporterFields.map((field) => (
            <span key={field}>{renderFilter(field, "mobile")}</span>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table {...mobileCards.tableProps} className="w-full text-sm">
          <thead className="sticky top-0 z-30 bg-muted">
            <tr className="border-b text-left text-muted-foreground">
              {transporterFields.map((field) => (
                <th
                  key={field}
                  className={`px-4 py-3 font-medium ${transporterKinds[field] === "number" ? "text-right" : ""}`}
                >
                  {renderFilter(field, "desktop")}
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
                <td className="px-4 py-3 font-medium">{t.name}</td>
                <td className="px-4 py-3 text-muted-foreground">{t.phone || "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums">{fmtUsd(t.totalCharged)}</td>
                <td
                  className={`px-4 py-3 text-right tabular-nums ${t.totalPaid > 0 ? "text-green-600 dark:text-green-400" : ""}`}
                >
                  {fmtUsd(t.totalPaid)}
                </td>
                <td
                  className={`px-4 py-3 text-right tabular-nums font-medium ${t.outstanding > 0 ? "text-red-600 dark:text-red-400" : t.outstanding < 0 ? "text-green-600 dark:text-green-400" : ""}`}
                >
                  {fmtUsd(t.outstanding)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
