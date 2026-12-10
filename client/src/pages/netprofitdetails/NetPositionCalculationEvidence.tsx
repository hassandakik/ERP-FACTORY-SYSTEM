import type { ReactNode } from "react";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { getNetPositionEvidenceCopy } from "@/i18n/netPositionEvidenceTranslations";
import type { NetProfitData } from "../NetProfitDetailsTypes";
import { buildNetPositionEvidence } from "./netPositionEvidence";

type Props = {
  data: NetProfitData;
  movement?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  formatAmount: (amount: number | string | null | undefined) => string;
};

export function NetPositionCalculationEvidence({ data, formatAmount, movement, open, onOpenChange }: Props) {
  const copy = getNetPositionEvidenceCopy(useApplicationLanguageCode());
  const evidence = buildNetPositionEvidence(data);
  const rows = [
    [copy.assets, evidence.assets],
    [copy.liabilities, evidence.liabilities],
    [copy.equity, evidence.equityContribution],
    [copy.result, evidence.reportedNetPosition],
    [copy.formulaDifference, evidence.formulaDifference],
    [copy.assetsDifference, evidence.assetLineDifference],
    [copy.liabilitiesDifference, evidence.liabilityLineDifference],
  ] as const;
  return (
    <details
      open={open}
      onToggle={(event) => onOpenChange?.(event.currentTarget.open)}
      className="border-t px-5 py-3"
      data-testid="net-position-calculation-evidence"
    >
      <summary className="cursor-pointer text-sm font-semibold">{copy.title}</summary>
      {movement}
      <details className="mt-3 border-t pt-2">
        <summary className="cursor-pointer text-sm font-medium">{copy.categories}</summary>
        <p className="mt-2 text-xs text-muted-foreground">{copy.description}</p>
        <p className="mt-1 text-xs text-muted-foreground">{evidence.reportLabel}</p>
        <dl className="mt-3 space-y-1.5">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 text-sm">
              <dt>{label}</dt>
              <dd className="shrink-0 font-mono tabular-nums">{value === null ? copy.unknown : formatAmount(value)}</dd>
            </div>
          ))}
        </dl>
        {evidence.provisionalCurrency && (
          <p role="status" className="mt-2 text-sm text-amber-600">
            {copy.provisional}
          </p>
        )}

        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {[
            { label: copy.assets, categories: evidence.assetCategories },
            { label: copy.liabilities, categories: evidence.liabilityCategories },
          ].map(({ label, categories }) => (
            <div key={label} className="space-y-1 rounded-lg border p-3 text-sm">
              <h5 className="font-medium">{label}</h5>
              {categories.map((row) => (
                <div key={row.name} className="flex justify-between gap-2">
                  <span>{row.name}</span>
                  <span className="shrink-0 font-mono">{formatAmount(row.value)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </details>
    </details>
  );
}
