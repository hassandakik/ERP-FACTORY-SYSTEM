import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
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
        title: "Rentals unlinked",
        description: "Historical statements retained. No accounting vouchers were posted.",
      });
    },
    onError: (error: Error) => {
      toast({ title: "Unlink not confirmed", description: error.message, variant: "destructive" });
      void preview.refetch();
    },
  });
  const plan = preview.data;

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-testid="button-hadi-unlink-rentals">
        <Unlink className="me-2 h-4 w-4" /> Unlink &amp; Keep History
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!apply.isPending) setOpen(value);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Unlink shared rentals</DialogTitle>
            <DialogDescription>
              Separate all five reviewed HADI L'SHI rentals from Properties. Keep the original rent and payment history
              in both companies and record future payments independently. No cash movement, balance deductions or new
              vouchers.
            </DialogDescription>
          </DialogHeader>
          {preview.isFetching ? (
            <p className="text-sm text-muted-foreground">Checking current statements and voucher evidence…</p>
          ) : preview.isError ? (
            <p role="alert" className="text-sm text-destructive">
              Unable to verify the unlink preview.
              <ErrorHelpButton />
            </p>
          ) : plan && !plan.canApply ? (
            <p role="alert" className="text-sm text-destructive">
              {plan.reason}
              <ErrorHelpButton />
            </p>
          ) : plan?.canApply ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Statement date: {plan.asOf}</p>
              <div className="overflow-x-auto">
                <MobileCardsTable className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-start">Rental</th>
                      <th className="text-end">Expected</th>
                      <th className="text-end">Paid</th>
                      <th className="text-end">Outstanding</th>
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
              <p className="text-xs text-muted-foreground">
                If any statement changes after review, the operation will be refused without partially unlinking
                rentals.
              </p>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={apply.isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!plan?.canApply || preview.isFetching || preview.isError || apply.isPending}
              onClick={() => {
                if (plan?.canApply) apply.mutate(plan.planHash);
              }}
            >
              {apply.isPending ? "Unlinking…" : "Confirm Unlink & Keep History"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
