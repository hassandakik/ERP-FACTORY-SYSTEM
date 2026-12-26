// Extracted from ./IntercompanyRequests.tsx
import { Button } from "@/components/ui/button";
import { CheckCircle, XCircle } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";

export interface ICRequest {
  id: number;
  fromCompanyName: string;
  destCompanyName: string;
  destCompanyId: number;
  fromVoucherNumber: string;
  fromVoucherDate: string;
  amount: string;
  description: string | null;
  status: string;
  createdAt: string;
  approvedByUsername: string | null;
  approvedAt: string | null;
  dismissNote: string | null;
  linkDestLedgerAccountId: number;
  linkDestLedgerName: string;
  chosenAccountName: string | null;
  destVoucherId: number | null;
}

export function IntercompanyRequestActions({
  setApproveDialogRequest,
  req,
  setSelectedAccountId,
  setApproveDescription,
  setDismissDialogRequest,
  setDismissNote,
}: {
  setApproveDialogRequest: Dispatch<SetStateAction<ICRequest | null>>;
  req: ICRequest;
  setSelectedAccountId: Dispatch<SetStateAction<string>>;
  setApproveDescription: Dispatch<SetStateAction<string>>;
  setDismissDialogRequest: Dispatch<SetStateAction<ICRequest | null>>;
  setDismissNote: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <div className="mt-3 flex gap-2">
      <Button
        size="sm"
        onClick={() => {
          setApproveDialogRequest(req);
          setSelectedAccountId("");
          setApproveDescription("");
        }}
        data-testid={`button-approve-${req.id}`}
      >
        <CheckCircle className="h-3.5 w-3.5 me-1.5" />
        {t("intercompany.approve")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setDismissDialogRequest(req);
          setDismissNote("");
        }}
        data-testid={`button-dismiss-${req.id}`}
      >
        <XCircle className="h-3.5 w-3.5 me-1.5" />
        {t("intercompany.dismiss")}
      </Button>
    </div>
  );
}
