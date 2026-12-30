import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { PropertiesCreditHandoverPanel } from "./PropertiesCreditHandoverPanel";
import {
  testCutoverPhrase,
  type CommittedResult,
  type TestCutoverBlocker,
  type TestOtwReview,
  type TestStatus,
} from "./propertiesTestCutoverRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

export function TestCutoverStatusNotes(props: {
  isPending: boolean;
  error: Error | null;
  data: TestStatus | undefined;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { data } = props;
  return (
    <>
      {props.isPending && <p className="text-sm">{t("poimport.checkingTestDatabaseAuthorizat")}</p>}
      {props.error && (
        <ErrorText role="alert" className="text-destructive text-sm">
          {props.error.message}
        </ErrorText>
      )}
      {data?.enabled === false && (
        <p className="text-sm text-muted-foreground">
          {tNode("poimport.enableTheIsolatedTest", { message: data.message })}
        </p>
      )}
      {data?.enabled && (
        <p className="text-sm font-medium break-all">
          {tNode("poimport.authorizedTestDatabase", { database: data.database })}
        </p>
      )}
    </>
  );
}

export function TestCutoverCommittedResult(props: {
  result: CommittedResult;
  erpCompanyId: number;
  onDownload: () => void;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { result } = props;
  return (
    <div className="space-y-2 rounded border p-3">
      <p className="font-semibold">{tNode("poimport.committedToTheTest", { id: result.id })}</p>
      <p>
        {tNode("poimport.otwContainersUsdOriginal", {
          convertedContainers: result.payload.convertedContainers,
          landedTotal: result.payload.otwSummary.landedTotal,
          originalLineCount: result.payload.otwSummary.originalLineCount,
          count: result.payload.otwSummary.supplierIds.length,
        })}
      </p>
      <p className="text-sm">
        {tNode("poimport.protectedExcludedHistoryContai", {
          containers: result.payload.otwSummary.protectedHistory.containers,
          purchaseOrders: result.payload.otwSummary.protectedHistory.purchaseOrders,
          checkedPairCount: result.payload.independentConsolidation.checkedPairCount,
        })}
      </p>
      <Button type="button" variant="outline" onClick={props.onDownload}>
        {t("poimport.downloadCommittedResult")}
      </Button>
      <PropertiesCreditHandoverPanel erpCompanyId={props.erpCompanyId} />
      <p className="text-sm text-muted-foreground">{t("poimport.thisIsAPermanent")}</p>
    </div>
  );
}

export function TestCutoverBlockerList(props: { blockers: TestCutoverBlocker[]; compactMode?: boolean }) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="font-medium">{t("poimport.remainingStepsBeforePermanent")}</p>
      {props.compactMode ? (
        <p className="text-sm">{t("poimport.captureAndVerifyThe")}</p>
      ) : (
        props.blockers.map((blocker, index) => (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm" key={index}>
            <span>{blocker.message}</span>
            <a href={"#" + blocker.target} className="font-medium underline">
              {blocker.label}
            </a>
          </div>
        ))
      )}
    </div>
  );
}

type TextField = { value: string; onChange: (value: string) => void };

export function TestCutoverApprovalForm(props: {
  otw: TestOtwReview;
  pending: boolean;
  canCommit: boolean;
  backupReference: TextField;
  provisioningEvidence: TextField;
  confirmation: TextField;
  reviewed: boolean;
  onReviewedChange: (checked: boolean) => void;
  onStart: () => void;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { otw, pending } = props;
  return (
    <>
      <p className="font-medium">
        {tNode("poimport.reviewedTestScopeOtw", { count: otw.containerIds.length, landedTotal: otw.landedTotal })}
      </p>
      <p className="text-sm text-muted-foreground">{t("poimport.thisUsesTheCurrent")}</p>
      <label className="block text-sm">
        {t("poimport.verifiedTestBackupSnapshot")}
        <input
          className="block w-full rounded border bg-background p-2"
          value={props.backupReference.value}
          onChange={(e) => props.backupReference.onChange(e.target.value)}
          disabled={pending}
          maxLength={2000}
          placeholder={t("poimport.verifiedRecoveryPointId")}
        />
      </label>
      <p className="text-xs text-muted-foreground">{t("poimport.enterARealRecovery")}</p>
      <label className="block text-sm">
        {t("poimport.dedicatedAccountSetupApproval")}
        <input
          className="block w-full rounded border bg-background p-2"
          value={props.provisioningEvidence.value}
          onChange={(e) => props.provisioningEvidence.onChange(e.target.value)}
          disabled={pending}
          maxLength={2000}
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={props.reviewed}
          disabled={pending}
          onChange={(e) => props.onReviewedChange(e.target.checked)}
        />
        {t("poimport.iVerifiedThisIs")}
      </label>
      <label className="block text-sm">
        {tNode("poimport.type2", { testCutoverPhrase })}
        <input
          className="block w-full rounded border bg-background p-2"
          value={props.confirmation.value}
          onChange={(e) => props.confirmation.onChange(e.target.value)}
          disabled={pending}
          autoComplete="off"
        />
      </label>
      <Button
        variant="destructive"
        type="button"
        disabled={!props.canCommit}
        isLoading={pending && t("poimport.executingAndReconcilingTest")}
        onClick={props.onStart}
      >
        {t("poimport.permanentlyTransferOtwOn")}
      </Button>
    </>
  );
}
