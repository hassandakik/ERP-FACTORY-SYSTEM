// Extracted from ./UnifiedAccountingRollout.tsx
import { ErrorText } from "@/components/error-help/ErrorText";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { Readiness } from "@/pages/unified-accounting-rollout/UnifiedAccountingRolloutTypes";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { TabsContent } from "@/components/ui/tabs";
import type { useUnifiedAccountingRolloutState } from "./useUnifiedAccountingRolloutState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedAccountingRolloutCatalog } from "@/i18n/catalog/unified-accounting-rollout";

export function UnifiedAccountingReadinessCard({ d }: { d: Readiness }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{mt("unified-accounting-rollout.sourceLevelReleaseReadiness")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <p className="text-xs text-muted-foreground">{mt("unified-accounting-rollout.trialBalance")}</p>
            <p className="font-semibold">
              {d.bookedTrial.balanced
                ? mt("unified-accounting-rollout.balanced")
                : mt("unified-accounting-rollout.unbalanced")}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{mt("unified-accounting-rollout.unexplainedUsd")}</p>
            <p className="font-semibold">{d.bookedTrial.differenceUsd}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{mt("unified-accounting-rollout.missingTables")}</p>
            <p className="font-semibold">{d.schema.missing.length}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              {mt("unified-accounting-rollout.unprotectedPolicyLessTables")}
            </p>
            <p className="font-semibold">{d.schema.unprotected.length}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">
              {mt("unified-accounting-rollout.historicalFxMissingEntries")}
            </p>
            <p className="font-semibold">{d.historicalFx.unresolvedEntryCount}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{mt("unified-accounting-rollout.voucherEditMetadataFk")}</p>
            <p className="font-semibold">
              {d.metadataEntryReferencesCompatible
                ? mt("unified-accounting-rollout.sourceGateClearedReview")
                : mt("unified-accounting-rollout.blocked")}
            </p>
          </div>
        </div>
        {d.blockers.length === 0 ? (
          <p className="text-sm font-medium">{mt("unified-accounting-rollout.structuralChecksPassedIndepend")}</p>
        ) : (
          <p className="text-sm text-destructive font-medium">
            {mtNode("unified-accounting-rollout.rolloutBlockerSPilot", { count: d.blockers.length })}
          </p>
        )}
        {d.blockers.map((msg, i) => (
          <ErrorText role="alert" key={i} className="text-sm text-destructive">
            • {msg}
          </ErrorText>
        ))}
        {d.warnings.map((msg, i) => (
          <p key={i} className="text-sm text-muted-foreground">
            • {msg}
          </p>
        ))}
        <h3 className="font-semibold">{mt("unified-accounting-rollout.scopedMetadataSchemaVerificati")}</h3>
        <div className="overflow-x-auto max-h-[420px]">
          <SchemaTables d={d} />
        </div>
        <p className="text-sm font-medium">
          {mtNode("unified-accounting-rollout.perpetualInventoryActivationNo", {
            value: d.posting.perpetualReady
              ? mt("unified-accounting-rollout.true")
              : mt("unified-accounting-rollout.false"),
          })}
        </p>
      </CardContent>
    </Card>
  );
}

function SchemaTables({ d }: { d: Readiness }) {
  const { t: mt } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <MobileCardsTable className="w-full text-sm">
      <thead>
        <tr className="text-start border-b">
          <th className="p-2">{mt("unified-accounting-rollout.table")}</th>
          <th className="p-2">{mt("unified-accounting-rollout.exists")}</th>
          <th className="p-2">RLS</th>
          <th className="p-2">{mt("unified-accounting-rollout.forceRls")}</th>
          <th className="p-2">{mt("unified-accounting-rollout.policyExists")}</th>
        </tr>
      </thead>
      <tbody>
        {d.schema.tables.map((t) => (
          <tr key={t.name} className="border-b">
            <td className="p-2">{t.name}</td>
            <td className="p-2">
              {t.exists ? mt("unified-accounting-rollout.yes") : mt("unified-accounting-rollout.missing")}
            </td>
            <td className="p-2">
              {t.rls ? mt("unified-accounting-rollout.yes") : mt("unified-accounting-rollout.no")}
            </td>
            <td className="p-2">
              {t.forced ? mt("unified-accounting-rollout.yes") : mt("unified-accounting-rollout.no")}
            </td>
            <td className="p-2">
              {t.hasPolicy ? mt("unified-accounting-rollout.yes") : mt("unified-accounting-rollout.no")}
            </td>
          </tr>
        ))}
      </tbody>
    </MobileCardsTable>
  );
}

/** The panel of the open tab until the readiness it reads from is there. */
export function ReadinessPending({
  tab,
  readiness,
}: Pick<ReturnType<typeof useUnifiedAccountingRolloutState>, "tab" | "readiness">) {
  const { t: mt } = useModuleTranslation(unifiedAccountingRolloutCatalog);
  return (
    <TabsContent value={tab}>
      {readiness.isLoading && <LoadingState title={mt("unified-accounting-rollout.loadingCurrentCompanyTrial")} />}
      {readiness.isError && (
        <ErrorState
          title={mt("unified-accounting-rollout.couldNotLoadRelease")}
          description={readiness.error.message}
          actionLabel={mt("unified-accounting-rollout.retry")}
          onAction={() => void readiness.refetch()}
        />
      )}
    </TabsContent>
  );
}
