import { PageHeader } from "@/components/PageHeader";
import { useLinkedTradesEditorContentState } from "./useLinkedTradesEditorContentState";
import { LinkedTradesEditorContentCardSection, RedistributeInvoiceCard } from "./LinkedTradesEditorContentCardSection";
import { SharedInvoiceConfirmationCard } from "./SharedInvoiceConfirmationCard";

export function LinkedTradesEditorContent(props: { physicalContainerId?: number; embedded?: boolean }) {
  const state = useLinkedTradesEditorContentState(props);
  const { embedded } = state;

  return (
    <div
      className={embedded ? "space-y-4" : "w-full min-w-0 max-w-full space-y-6 pb-12"}
      data-testid="intercompany-linked-editor"
    >
      {!embedded && (
        <PageHeader
          title="Linked Container POs & Shared Charges"
          subtitle="Price edits and confirmed costs remain synchronized between Properties and the destination ERP company."
        />
      )}
      <p className="text-sm text-muted-foreground">
        Each edit is a single audited transaction. Original supplier vouchers remain unchanged. Offloaded or sold
        containers are protected until the inventory adjustment workflow is available.
      </p>

      <LinkedTradesEditorContentCardSection {...state} />

      {state.isProperties && <SharedInvoiceConfirmationCard {...state} />}

      <RedistributeInvoiceCard {...state} />
    </div>
  );
}

/** Route-level wrapper stays compatible with wouter RouteComponentProps. */
export default function LinkedTradesEditor() {
  return <LinkedTradesEditorContent />;
}
