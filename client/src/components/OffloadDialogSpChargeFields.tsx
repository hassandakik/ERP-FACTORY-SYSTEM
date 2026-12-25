// Extracted from ./OffloadDialog.tsx
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useOffloadDialogModel } from "./OffloadDialogModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog } from "@/i18n/catalog/offload";

export function OffloadDialogSpChargeFields({ m }: { m: ReturnType<typeof useOffloadDialogModel> }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <>
      {/* SP — Duties */}
      <div className="space-y-1.5">
        <Label className="text-sm font-medium">{t("offload.duties")}</Label>
        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-start">
          <div className="col-span-1 sm:col-span-3">
            <AmountSection m={m} />
          </div>
          <div className="col-span-2 sm:col-span-4">
            <Select
              value={m.spDutiesMethod}
              onValueChange={(v) => {
                m.setSpDutiesMethod(v as "prepaid_expenses" | "parent_agent");
                m.setSpDutiesAgentId("");
              }}
            >
              <SelectTrigger aria-label={t("offload.duties")} data-testid="select-sp-duties-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="prepaid_expenses">{t("offload.prepaidExpenses")}</SelectItem>
                <SelectItem value="parent_agent">{t("offload.agentViaHadiL")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {m.spDutiesMethod === "prepaid_expenses" ? (
            <div className="col-span-2 sm:col-span-5 flex items-center h-9 px-3 rounded-md border bg-muted/40 text-sm text-muted-foreground">
              {m.spPrepaidExpAcct?.name ?? t("offload.prepaidExpenses")}
            </div>
          ) : (
            <div className="col-span-2 sm:col-span-5">
              <Select value={m.spDutiesAgentId} onValueChange={m.setSpDutiesAgentId}>
                <SelectTrigger aria-label={t("offload.agent")} data-testid="select-sp-duties-agent">
                  <SelectValue placeholder={t("offload.selectAgent")} />
                </SelectTrigger>
                <SelectContent>
                  {m.parentAgents.map((a) => (
                    <SelectItem key={a.ledger_account_id} value={String(a.ledger_account_id)}>
                      {a.account_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </div>

      {/* SP — Transport */}
      <div className="space-y-1.5">
        <Label className="text-sm font-medium">{t("offload.transport")}</Label>
        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-start">
          <div className="col-span-1 sm:col-span-3">
            <NumericInput
              step="0.01"
              min="0"
              placeholder={t("offload.amount")}
              value={m.spTransportAmount}
              onChange={(e) => m.setSpTransportAmount(e.target.value)}
              data-testid="input-sp-transport"
            />
          </div>
          <div className="col-span-2 sm:col-span-4">
            <Select
              value={m.spTransportMethod}
              onValueChange={(v) => {
                m.setSpTransportMethod(v as "prepaid_expenses" | "parent_agent");
                m.setSpTransportAgentId("");
              }}
            >
              <SelectTrigger aria-label={t("offload.transport")} data-testid="select-sp-transport-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="prepaid_expenses">{t("offload.prepaidExpenses")}</SelectItem>
                <SelectItem value="parent_agent">{t("offload.agentViaHadiL")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {m.spTransportMethod === "prepaid_expenses" ? (
            <div className="col-span-2 sm:col-span-5 flex items-center h-9 px-3 rounded-md border bg-muted/40 text-sm text-muted-foreground">
              {m.spPrepaidExpAcct?.name ?? t("offload.prepaidExpenses")}
            </div>
          ) : (
            <div className="col-span-2 sm:col-span-5">
              <Select value={m.spTransportAgentId} onValueChange={m.setSpTransportAgentId}>
                <SelectTrigger aria-label={t("offload.agent")} data-testid="select-sp-transport-agent">
                  <SelectValue placeholder={t("offload.selectAgent")} />
                </SelectTrigger>
                <SelectContent>
                  {m.parentAgents.map((a) => (
                    <SelectItem key={a.ledger_account_id} value={String(a.ledger_account_id)}>
                      {a.account_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function AmountSection({ m }: { m: ReturnType<typeof useOffloadDialogModel> }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <NumericInput
      step="0.01"
      min="0"
      placeholder={t("offload.amount")}
      value={m.spDutiesAmount}
      onChange={(e) => m.setSpDutiesAmount(e.target.value)}
      data-testid="input-sp-duties"
    />
  );
}
