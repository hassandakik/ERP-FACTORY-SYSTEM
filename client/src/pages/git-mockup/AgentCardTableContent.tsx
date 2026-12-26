// Extracted from ./AgentCardTable.tsx
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Badge } from "@/components/ui/badge";
import { fmtD } from "./helpers";
import { useAgentCardTableState } from "./useAgentCardTableState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

export function AgentCardTableContent({
  clearedRows,
  isReconciled,
  openAndPartial,
  showCleared,
}: Pick<ReturnType<typeof useAgentCardTableState>, "clearedRows" | "isReconciled" | "openAndPartial" | "showCleared">) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <>
      {showCleared &&
        clearedRows.map((r) => (
          <tr key={`cleared-${r.id}`} className="border-b bg-slate-50/60 dark:bg-slate-800/20 opacity-70">
            <td className="py-0.5 px-2 font-mono text-muted-foreground">{r.containerNumber}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{r.supplierCode ?? "—"}</td>
            <td className="py-0.5 px-2 font-mono text-muted-foreground">{r.numberPlate ?? "—"}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{fmtD(r.offloadDate ?? null)}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{fmtD(r.borderDate)}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{r.transporter ?? "—"}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{r.location ?? "—"}</td>
            <td className="py-0.5 px-2 text-end text-muted-foreground">{formatUsd(r.dutyFee, 0)}</td>
            <td className="py-0.5 px-2 text-end text-success-soft-foreground">{formatUsd(r.dutyFee, 0)}</td>
            <td className="py-0.5 px-2 text-end text-muted-foreground">—</td>
            <td className="py-0.5 px-2 text-center">
              <Badge
                variant="outline"
                className="text-[11px] text-muted-foreground border-border no-default-active-elevate"
              >
                {t("git-mockup.cleared")}
              </Badge>
            </td>
            <td />
          </tr>
        ))}
      {showCleared &&
        isReconciled &&
        openAndPartial.map((r) => (
          <tr key={`reconciled-${r.id}`} className="border-b bg-purple-50/60 dark:bg-purple-900/10 opacity-70">
            <td className="py-0.5 px-2 font-mono text-muted-foreground">{r.containerNumber}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{r.supplierCode ?? "—"}</td>
            <td className="py-0.5 px-2 font-mono text-muted-foreground">{r.numberPlate ?? "—"}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{fmtD(r.offloadDate ?? null)}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{fmtD(r.borderDate)}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{r.transporter ?? "—"}</td>
            <td className="py-0.5 px-2 text-muted-foreground">{r.location ?? "—"}</td>
            <td className="py-0.5 px-2 text-end text-muted-foreground">{formatUsd(r.dutyFee, 0)}</td>
            <td className="py-0.5 px-2 text-end text-success-soft-foreground">
              {r.clearedAmount > 0 ? formatUsd(r.clearedAmount, 0) : "—"}
            </td>
            <td className="py-0.5 px-2 text-end text-muted-foreground">—</td>
            <td className="py-0.5 px-2 text-center">
              <Badge variant="info" className="text-[11px] no-default-active-elevate">
                {t("git-mockup.manual")}
              </Badge>
            </td>
            <td />
          </tr>
        ))}
    </>
  );
}
