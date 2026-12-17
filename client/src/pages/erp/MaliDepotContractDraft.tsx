import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/queryClient";

type DraftInput = { tenantName: string; unitId: number; prepaidAccountId: number; expenseAccountId: number };
type Draft = DraftInput & {
  status: "DRAFT";
  startDate: string;
  rentalAmount: string;
  openingAmount: string;
  currency: "CFA";
  billingPolicy: "CALENDAR_MONTH";
};

const endpoint = "/api/erp/rental/admin/mali-depot-1-contract-draft";

export function MaliDepotContractDraft() {
  const query = useMutation({
    mutationFn: async (input: DraftInput | null) => {
      const result = input ? await apiRequest("POST", endpoint, input) : await apiRequest("GET", endpoint);
      const { draft } = (await result.json()) as { draft: Draft | null };
      return draft;
    },
  });
  const draft = query.data;
  return (
    <section className="rounded border p-3">
      <h3 className="font-medium">Depot 1 contract draft</h3>
      <p className="text-sm">
        Saves a review record only. It does not start a lease or create payable periods, payments or journals.
      </p>
      {draft ? (
        <div role="status" className="mt-2 space-y-1 text-sm">
          <p>
            {draft.status} · {draft.tenantName} · Unit #{draft.unitId}
          </p>
          <p>
            Starts {draft.startDate} · calendar-month rent {draft.rentalAmount} {draft.currency}
          </p>
          <p>
            January opening: {draft.openingAmount} CFA · Prepaid asset #{draft.prepaidAccountId} · Expense #
            {draft.expenseAccountId}
          </p>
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
            Tenant name
            <Input required name="tenantName" maxLength={160} autoComplete="off" />
          </label>
          <label className="block text-sm">
            Depot 1 unit ID
            <Input required name="unitId" type="number" min={1} step={1} />
          </label>
          <label className="block text-sm">
            Prepaid asset account ID
            <Input required name="prepaidAccountId" type="number" min={1} step={1} />
          </label>
          <label className="block text-sm">
            Rental expense account ID
            <Input required name="expenseAccountId" type="number" min={1} step={1} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={query.isPending}>
              Save review draft
            </Button>
            <Button type="button" variant="outline" disabled={query.isPending} onClick={() => query.mutate(null)}>
              Load saved draft
            </Button>
          </div>
        </form>
      )}
      {query.isSuccess && !draft && (
        <p role="status" className="text-sm">
          No Depot 1 draft has been saved.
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
