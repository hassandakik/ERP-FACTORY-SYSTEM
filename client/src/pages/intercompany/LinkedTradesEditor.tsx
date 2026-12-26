import { PageHeader } from "@/components/PageHeader";
import { useLinkedTradesEditorContentState } from "./useLinkedTradesEditorContentState";
import { LinkedTradesEditorContentCardSection, RedistributeInvoiceCard } from "./LinkedTradesEditorContentCardSection";
import { SharedInvoiceConfirmationCard } from "./SharedInvoiceConfirmationCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";

export function LinkedTradesEditorContent(props: { physicalContainerId?: number; embedded?: boolean }) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const state = useLinkedTradesEditorContentState(props);
  const { embedded } = state;

  return (
    <div
      className={embedded ? "space-y-4" : "w-full min-w-0 max-w-full space-y-6 pb-12"}
      data-testid="intercompany-linked-editor"
    >
      {!embedded && (
        <PageHeader
          title={t("intercompany.linkedContainerPosShared")}
          subtitle={t("intercompany.priceEditsAndConfirmed")}
        />
      )}
      <p className="text-sm text-muted-foreground">{t("intercompany.eachEditIsA")}</p>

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
