// Extracted from ./TransporterStatementModel.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { Transporter } from "./types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transporterstatementCatalog } from "@/i18n/catalog/transporterstatement";

export function TransporterStatementTransporterSelect({
  loadingTransporters,
  selectedAccountId,
  setSelectedAccountId,
  transporters,
}: {
  loadingTransporters: boolean;
  selectedAccountId: string;
  setSelectedAccountId: Dispatch<SetStateAction<string>>;
  transporters: Transporter[];
}) {
  const { t: mt } = useModuleTranslation(transporterstatementCatalog);
  return (
    <div className="flex w-full flex-col gap-1 sm:w-auto sm:min-w-[220px]">
      <Label htmlFor="transporter-statement-account" className="text-xs text-muted-foreground">
        {mt("transporterstatement.transporterAccount")}
      </Label>
      {loadingTransporters ? (
        <Skeleton className="h-9 w-[220px]" />
      ) : (
        <Select value={selectedAccountId} onValueChange={setSelectedAccountId} data-testid="select-transporter">
          <SelectTrigger
            id="transporter-statement-account"
            className="w-full sm:w-[220px]"
            data-testid="trigger-transporter"
          >
            <SelectValue placeholder={mt("transporterstatement.selectTransporter")} />
          </SelectTrigger>
          <SelectContent>
            {transporters.length === 0 && (
              <SelectItem value="__none__" disabled>
                {mt("transporterstatement.noActiveOtwTransporters")}
              </SelectItem>
            )}
            {transporters.map((t) => (
              <SelectItem key={t.id} value={String(t.id)} data-testid={`option-transporter-${t.id}`}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
