import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { maliDepotRentText } from "@/i18n/maliDepotRentTranslations";
import { apiRequest } from "@/lib/queryClient";
import { erpEndpoints } from "@/lib/api/erpEndpoints";

type DraftInput = { tenantName: string; unitId: number; prepaidAccountId: number; expenseAccountId: number };
type Draft = DraftInput & {
  status: "DRAFT";
  startDate: string;
  rentalAmount: string;
  openingAmount: string;
  currency: "CFA";
  billingPolicy: "CALENDAR_MONTH";
};

export function MaliDepotContractDraft() {
  const text = maliDepotRentText(useApplicationLanguageCode());
  const query = useMutation({
    mutationFn: async (input: DraftInput | null) => {
      const endpoint = erpEndpoints.maliDepotContractDraft;
      const result = input ? await apiRequest("POST", endpoint, input) : await apiRequest("GET", endpoint);
      const { draft } = (await result.json()) as { draft: Draft | null };
      return draft;
    },
  });
  const draft = query.data;
  return (
    <section className="rounded border p-3">
      <h3 className="font-medium">{text("draftTitle")}</h3>
      <p className="text-sm">{text("draftHelp")}</p>
      {draft ? (
        <div role="status" className="mt-2 space-y-1 text-sm">
          <p>{text("unitSummary", draft.status, draft.tenantName, draft.unitId)}</p>
          <p>{text("startSummary", draft.startDate, draft.rentalAmount, draft.currency)}</p>
          <p>{text("openingSummary", draft.openingAmount, draft.prepaidAccountId, draft.expenseAccountId)}</p>
        </div>
      ) : (
        <form
          className="mt-2 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            query.mutate({
              tenantName: String(data.get("tenantName") ?? ""),
              unitId: Number(data.get("unitId")),
              prepaidAccountId: Number(data.get("prepaidAccountId")),
              expenseAccountId: Number(data.get("expenseAccountId")),
            });
          }}
        >
          <label className="block text-sm">
            {text("tenant")}
            <Input required name="tenantName" maxLength={160} autoComplete="off" />
          </label>
          <label className="block text-sm">
            {text("unit")}
            <Input required name="unitId" type="number" min={1} step={1} />
          </label>
          <label className="block text-sm">
            {text("prepaidAsset")}
            <Input required name="prepaidAccountId" type="number" min={1} step={1} />
          </label>
          <label className="block text-sm">
            {text("rentalExpense")}
            <Input required name="expenseAccountId" type="number" min={1} step={1} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              className="h-auto min-h-9 max-w-full whitespace-normal text-start"
              disabled={query.isPending}
            >
              {text("saveDraft")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-9 max-w-full whitespace-normal text-start"
              disabled={query.isPending}
              onClick={() => query.mutate(null)}
            >
              {text("loadDraft")}
            </Button>
          </div>
        </form>
      )}
      {query.isSuccess && !draft && (
        <p role="status" className="text-sm">
          {text("noDraft")}
        </p>
      )}
      {query.error && (
        <p role="alert" className="text-sm text-destructive">
          {query.error.message}
        </p>
      )}
    </section>
  );
}
