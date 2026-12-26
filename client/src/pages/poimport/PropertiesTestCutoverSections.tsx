import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import { PropertiesCreditHandoverPanel } from "./PropertiesCreditHandoverPanel";
import {
  testCutoverPhrase,
  type CommittedResult,
  type TestCutoverBlocker,
  type TestOtwReview,
  type TestStatus,
} from "./propertiesTestCutoverRules";

export function TestCutoverStatusNotes(props: {
  isPending: boolean;
  error: Error | null;
  data: TestStatus | undefined;
}) {
  const { data } = props;
  return (
    <>
      {props.isPending && <p className="text-sm">Checking test database authorization…</p>}
      {props.error && (
        <p role="alert" className="text-destructive text-sm">
          {props.error.message}
          <ErrorHelpButton />
        </p>
      )}
      {data?.enabled === false && (
        <p className="text-sm text-muted-foreground">
          {data.message} Enable the isolated test transfer only on a verified copy; never on the live service. On live,
          use the Production OTW transfer below.
        </p>
      )}
      {data?.enabled && <p className="text-sm font-medium break-all">Authorized test database: {data.database}</p>}
    </>
  );
}

export function TestCutoverCommittedResult(props: {
  result: CommittedResult;
  erpCompanyId: number;
  onDownload: () => void;
}) {
  const { result } = props;
  return (
    <div className="space-y-2 rounded border p-3">
      <p className="font-semibold">Committed to the test database — event #{result.id}</p>
      <p>
        {result.payload.convertedContainers} OTW containers · USD {result.payload.otwSummary.landedTotal} ·{" "}
        {result.payload.otwSummary.originalLineCount} original PO lines · {result.payload.otwSummary.supplierIds.length}{" "}
        transferred supplier identities
      </p>
      <p className="text-sm">
        Protected excluded history: {result.payload.otwSummary.protectedHistory.containers} containers,{" "}
        {result.payload.otwSummary.protectedHistory.purchaseOrders} POs. Independent consolidation:{" "}
        {result.payload.independentConsolidation.checkedPairCount} exact pairs verified.
      </p>
      <Button type="button" variant="outline" onClick={props.onDownload}>
        Download committed result
      </Button>
      <PropertiesCreditHandoverPanel erpCompanyId={props.erpCompanyId} />
      <p className="text-sm text-muted-foreground">
        This is a permanent test change, not production approval. Restore the test backup to repeat from the original
        state.
      </p>
    </div>
  );
}

export function TestCutoverBlockerList(props: { blockers: TestCutoverBlocker[]; compactMode?: boolean }) {
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="font-medium">Remaining steps before permanent transfer</p>
      {props.compactMode ? (
        <p className="text-sm">
          Capture and verify the complete review above, and resolve any accounting or identity holds. The transfer stays
          locked until both full-group previews are valid.
        </p>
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
  const { otw, pending } = props;
  return (
    <>
      <p className="font-medium">
        Reviewed test scope: {otw.containerIds.length} OTW containers at USD {otw.landedTotal}. Zero markup.
      </p>
      <p className="text-sm text-muted-foreground">
        This uses the current test snapshot, not a different production baseline. Dedicated accounts are created only
        after approval. Any unresolved hold or reconciliation mismatch rolls the entire transaction back.
      </p>
      <label className="block text-sm">
        Verified test backup / snapshot reference (operator must verify separately)
        <input
          className="block w-full rounded border bg-background p-2"
          value={props.backupReference.value}
          onChange={(e) => props.backupReference.onChange(e.target.value)}
          disabled={pending}
          maxLength={2000}
          placeholder="Verified recovery point ID/date or recoverable test dump reference"
        />
      </label>
      <p className="text-xs text-muted-foreground">
        Enter a real recovery reference; a credit-pair note or accounting baseline JSON is not a database backup.
      </p>
      <label className="block text-sm">
        Dedicated account setup approval evidence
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
        I verified this is the isolated test database, have a recoverable backup, reviewed the exact test scope and
        approve permanent test postings and parent changes. I will not restore or write to production.
      </label>
      <label className="block text-sm">
        Type {testCutoverPhrase}
        <input
          className="block w-full rounded border bg-background p-2"
          value={props.confirmation.value}
          onChange={(e) => props.confirmation.onChange(e.target.value)}
          disabled={pending}
          autoComplete="off"
        />
      </label>
      <Button variant="destructive" type="button" disabled={pending || !props.canCommit} onClick={props.onStart}>
        {pending ? "Executing and reconciling test transfer…" : "Permanently transfer OTW on test database"}
      </Button>
    </>
  );
}
