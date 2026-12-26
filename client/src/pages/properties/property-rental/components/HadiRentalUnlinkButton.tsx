import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatUsd } from "@/lib/moneyDisplay";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";
import { saveErrorToast } from "@/lib/saveErrorToast";

type Rental = {
  contractId: number;
  unitNumber: string;
  tenantName: string;
  monthlyRent: string;
  expected: string;
  paid: string;
  outstanding: string;
};

type Preview =
  | { canApply: true; planHash: string; asOf: string; contracts: Rental[] }
  | { canApply: false; reason: string; contracts: [] };

const path = "/api/erp/rental/linked-rent-control";

export function HadiRentalUnlinkButton({ onComplete }: { onComplete: () => void }) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const preview = useQuery({
    queryKey: [path, "unlink-preview", 1],
    enabled: open,
    staleTime: 0,
    queryFn: async () => {
      const response = await apiRequest("GET", path + "?includeUnlinkPreview=1");
      return ((await response.json()) as { unlinkPreview: Preview }).unlinkPreview;
    },
  });
  const apply = useMutation({
    mutationFn: async (planHash: string) => {
      const response = await apiRequest("POST", path + "/unlink", { confirm: true, planHash });
      return response.json();
    },
    onSuccess: () => {
      onComplete();
      setOpen(false);
      void queryClient.invalidateQueries();
      toast({
        title: t("property-rental.rentalsUnlinked"),
        description: t("property-rental.historicalStatementsRetainedNo"),
      });
    },
    onError: (error: Error) => {
      saveErrorToast(toast, { title: t("property-rental.unlinkNotConfirmed") })(error);
      void preview.refetch();
    },
  });
  const plan = preview.data;

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-testid="button-hadi-unlink-rentals">
        <Unlink className="me-2 h-4 w-4" /> {t("property-rental.unlinkKeepHistory")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!apply.isPending) setOpen(value);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("property-rental.unlinkSharedRentals")}</DialogTitle>
            <DialogDescription>{t("property-rental.separateAllFiveReviewed")}</DialogDescription>
          </DialogHeader>
          {preview.isFetching ? (
            <p className="text-sm text-muted-foreground">{t("property-rental.checkingCurrentStatementsAnd")}</p>
          ) : preview.isError ? (
            <ErrorText role="alert" className="text-sm text-destructive">
              {t("property-rental.unableToVerifyThe")}
            </ErrorText>
          ) : plan && !plan.canApply ? (
            <ErrorText role="alert" className="text-sm text-destructive">
              {plan.reason}
            </ErrorText>
          ) : plan?.canApply ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                {tNode("property-rental.statementDate", { asOf: plan.asOf })}
              </p>
              <div className="overflow-x-auto">
                <MobileCardsTable className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-start">{t("property-rental.rental")}</th>
                      <th className="text-end">{t("property-rental.expected")}</th>
                      <th className="text-end">{t("property-rental.paid2")}</th>
                      <th className="text-end">{t("property-rental.outstanding2")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.contracts.map((item) => (
                      <tr className="border-b" key={item.contractId}>
                        <td className="py-2 pe-2">
                          <div className="font-medium">{item.unitNumber}</div>
                          <div className="text-xs text-muted-foreground">{item.tenantName}</div>
                        </td>
                        <td className="text-end tabular-nums">{formatUsd(Number(item.expected))}</td>
                        <td className="text-end tabular-nums">{formatUsd(Number(item.paid))}</td>
                        <td className="text-end tabular-nums">{formatUsd(Number(item.outstanding))}</td>
                      </tr>
                    ))}
                  </tbody>
                </MobileCardsTable>
              </div>
              <p className="text-xs text-muted-foreground">{t("property-rental.ifAnyStatementChanges")}</p>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={apply.isPending} onClick={() => setOpen(false)}>
              {t("property-rental.cancel")}
            </Button>
            <Button
              disabled={!plan?.canApply || preview.isFetching || preview.isError || apply.isPending}
              onClick={() => {
                if (plan?.canApply) apply.mutate(plan.planHash);
              }}
            >
              {apply.isPending ? t("property-rental.unlinking") : t("property-rental.confirmUnlinkKeepHistory")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
