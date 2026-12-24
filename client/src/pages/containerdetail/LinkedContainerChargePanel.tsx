import { useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { useLinkedTradesEditorContentState } from "../intercompany/useLinkedTradesEditorContentState";
import { SharedInvoiceConfirmationCard } from "../intercompany/SharedInvoiceConfirmationCard";
import { RedistributeInvoiceCard } from "../intercompany/RedistributeInvoiceCard";

export function LinkedContainerChargePanel({ containerId }: { containerId: number }) {
  const { selectedCompany } = useCompany();
  const [open, setOpen] = useState(false);
  if (selectedCompany?.companyType !== "properties" || !["Owner", "Developer"].includes(selectedCompany.role ?? ""))
    return null;
  return (
    <section className="space-y-3">
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide linked freight & charges" : "Add linked freight & charges"}
      </Button>
      {open && <Charges containerId={containerId} />}
    </section>
  );
}

function Charges({ containerId }: { containerId: number }) {
  const state = useLinkedTradesEditorContentState({ physicalContainerId: containerId, embedded: true });
  if (state.list.isLoading) return <p>Loading linked container…</p>;
  if (state.list.isError || !state.trades.length) return <p role="alert">No eligible linked container is available.</p>;
  return (
    <>
      <SharedInvoiceConfirmationCard {...state} requireFreightCreditor />
      <RedistributeInvoiceCard {...state} />
    </>
  );
}
