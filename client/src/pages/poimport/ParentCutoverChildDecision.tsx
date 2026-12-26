import type { ChildDecision, CutoverCompany, CutoverLedger } from "./parentCutoverTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

/** What happens to the company's parent link. */
function RelationshipDecisionSelect({
  d,
  disabled,
  onChange,
  c,
}: {
  d: ChildDecision;
  disabled: boolean;
  onChange: (patch: Partial<ChildDecision>) => void;
  c: CutoverCompany;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <label className="block text-sm">
      {t("poimport.relationshipDecision")}
      <select
        className="ms-2 rounded border bg-background p-2"
        value={d.action}
        disabled={disabled}
        onChange={(e) => onChange({ action: e.target.value as ChildDecision["action"] })}
      >
        <option value="">{t("poimport.unreviewed")}</option>
        <option value="keep">{t("poimport.keepOriginalParent")}</option>
        {c.active && c.companyType === "erp" && c.baseCurrency === "USD" && (
          <option value="reparent">{t("poimport.moveToProperties")}</option>
        )}
      </select>
    </label>
  );
}

/** The reviewed decision for one former child company: keep its parent or move it to Properties. */
export function ParentCutoverChildDecision({
  company: c,
  decision: d,
  oldCredit,
  parentAccounts,
  disabled,
  onChange,
}: {
  company: CutoverCompany;
  decision: ChildDecision;
  oldCredit: number | null;
  parentAccounts: CutoverLedger[];
  disabled: boolean;
  onChange: (patch: Partial<ChildDecision>) => void;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <div className="space-y-2 rounded border p-3">
      <p className="font-medium">
        {c.name} (#{c.id}, {c.companyType}
        {!c.active ? t("poimport.inactive") : ""})
      </p>
      <RelationshipDecisionSelect d={d} disabled={disabled} onChange={onChange} c={c} />
      <label className="block text-sm">
        {t("poimport.decisionEvidence")}
        <input
          className="block w-full rounded border bg-background p-2"
          value={d.evidence}
          maxLength={2000}
          disabled={disabled}
          onChange={(e) => onChange({ evidence: e.target.value })}
        />
      </label>
      {d.action === "reparent" && oldCredit !== null && (
        <>
          <p className="text-sm">{tNode("poimport.originalChildCreditPreserved", { oldCredit })}</p>
          <label className="block text-sm">
            {t("poimport.verifiedOriginalParentReceivab")}
            <select
              className="block w-full rounded border bg-background p-2"
              value={d.receivableId}
              disabled={disabled}
              onChange={(e) => onChange({ receivableId: e.target.value })}
            >
              <option value="">{t("poimport.selectFromOriginalParent")}</option>
              {parentAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {t("poimport.opening", {
                    id: String(a.id ?? ""),
                    name: String(a.name ?? ""),
                    openingBalance: String(a.openingBalance ?? "0"),
                  })}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            {t("poimport.creditPairEvidence")}
            <input
              className="block w-full rounded border bg-background p-2"
              value={d.creditEvidence}
              maxLength={2000}
              disabled={disabled}
              onChange={(e) => onChange({ creditEvidence: e.target.value })}
            />
          </label>
        </>
      )}
    </div>
  );
}
