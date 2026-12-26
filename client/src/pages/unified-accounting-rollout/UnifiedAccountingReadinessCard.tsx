// Extracted from ./UnifiedAccountingRollout.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { Readiness } from "@/pages/unified-accounting-rollout/UnifiedAccountingRolloutTypes";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { TabsContent } from "@/components/ui/tabs";
import type { useUnifiedAccountingRolloutState } from "./useUnifiedAccountingRolloutState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function UnifiedAccountingReadinessCard({ d }: { d: Readiness }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Source-level release readiness — not external certification</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <p className="text-xs text-muted-foreground">Trial balance</p>
            <p className="font-semibold">{d.bookedTrial.balanced ? "Balanced" : "Unbalanced"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Unexplained USD</p>
            <p className="font-semibold">{d.bookedTrial.differenceUsd}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Missing tables</p>
            <p className="font-semibold">{d.schema.missing.length}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Unprotected / policy-less tables</p>
            <p className="font-semibold">{d.schema.unprotected.length}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Historical FX missing entries</p>
            <p className="font-semibold">{d.historicalFx.unresolvedEntryCount}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Voucher-edit / metadata FK compatibility</p>
            <p className="font-semibold">
              {d.metadataEntryReferencesCompatible ? "Source gate cleared — review required" : "Blocked"}
            </p>
          </div>
        </div>
        {d.blockers.length === 0 ? (
          <p className="text-sm font-medium">
            Structural checks passed. Independent CI, financial and security evidence must still be reviewed before
            Owner promotion.
          </p>
        ) : (
          <p className="text-sm text-destructive font-medium">
            {d.blockers.length} rollout blocker(s). Pilot cannot be approved.
          </p>
        )}
        {d.blockers.map((msg, i) => (
          <p role="alert" key={i} className="text-sm text-destructive">
            • {msg}
            <ErrorHelpButton />
          </p>
        ))}
        {d.warnings.map((msg, i) => (
          <p key={i} className="text-sm text-muted-foreground">
            • {msg}
          </p>
        ))}
        <h3 className="font-semibold">Scoped metadata schema verification</h3>
        <div className="overflow-x-auto max-h-[420px]">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="text-start border-b">
                <th className="p-2">Table</th>
                <th className="p-2">Exists</th>
                <th className="p-2">RLS</th>
                <th className="p-2">FORCE RLS</th>
                <th className="p-2">Policy exists</th>
              </tr>
            </thead>
            <tbody>
              {d.schema.tables.map((t) => (
                <tr key={t.name} className="border-b">
                  <td className="p-2">{t.name}</td>
                  <td className="p-2">{t.exists ? "Yes" : "Missing"}</td>
                  <td className="p-2">{t.rls ? "Yes" : "No"}</td>
                  <td className="p-2">{t.forced ? "Yes" : "No"}</td>
                  <td className="p-2">{t.hasPolicy ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
        <p className="text-sm font-medium">
          Perpetual inventory activation: Not available through Phase 15. Global writer-ready:{" "}
          {d.posting.perpetualReady ? "True" : "False"}.
        </p>
      </CardContent>
    </Card>
  );
}

/** The panel of the open tab until the readiness it reads from is there. */
export function ReadinessPending({
  tab,
  readiness,
}: Pick<ReturnType<typeof useUnifiedAccountingRolloutState>, "tab" | "readiness">) {
  return (
    <TabsContent value={tab}>
      {readiness.isLoading && (
        <LoadingState title="Loading current company trial balance, policy and metadata controls" />
      )}
      {readiness.isError && (
        <ErrorState
          title="Could not load release readiness"
          description={readiness.error.message}
          actionLabel="Retry"
          onAction={() => void readiness.refetch()}
        />
      )}
    </TabsContent>
  );
}
