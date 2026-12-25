import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

interface UnresolvedOpening {
  entity_type: "ledger" | "bank" | "customer" | "supplier" | "employee" | "fixedAsset";
  id: number;
  name: string;
  code: string;
  raw_amount: string;
  side: "Dr" | "Cr";
}

interface Draft {
  currency: "USD" | "CFA" | "ZMW";
  historicalRate: string;
}

export function HistoricalOpeningResolver() {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const { toast } = useToast();
  const { displayCurrency } = useCurrencyContext();
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  // A draft choice and a previously cached unresolved balance must not leak
  // across company switches. Rate and opening amount are tenant data.
  useEffect(() => {
    setDrafts({});
  }, [companyId]);
  const query = useQuery<UnresolvedOpening[]>({
    queryKey: ["/api/accounts/multi-currency/unresolved-openings", companyId],
    enabled: !!companyId,
    staleTime: 30_000,
  });

  const rows = useMemo(() => query.data || [], [query.data]);
  const rowKeys = useMemo(() => new Set(rows.map((row) => `${row.entity_type}:${row.id}`)), [rows]);

  const mutation = useMutation({
    mutationFn: async ({ row, draft }: { row: UnresolvedOpening; draft: Draft }) => {
      return apiRequest("PUT", `/api/accounts/multi-currency/opening-balance/${row.entity_type}/${row.id}`, {
        nativeAmount: row.raw_amount,
        currency: draft.currency,
        historicalRate: draft.currency !== "USD" ? draft.historicalRate : "1",
        side: row.side,
      });
    },
    onSuccess: (_data, variables) => {
      toast({
        title: t("accounts.historicalValue"),
        description: t("accounts.nowPreservesNative", { name: String(variables.row.name) }),
      });
      const key = `${variables.row.entity_type}:${variables.row.id}`;
      setDrafts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/accounts/multi-currency/unresolved-openings"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/accounts/multi-currency/readiness"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/accounts/multi-currency/cash-bank-revaluation"] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.bankAccounts.list.path] });
    },
    onError: (error: ClientErrorLike) => {
      toast({
        title: t("accounts.couldNotResolve"),
        description: error?.message || t("accounts.checkCurrency"),
        variant: "destructive",
      });
    },
  });

  if (query.isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("accounts.checkingHistorical")}
        </CardContent>
      </Card>
    );
  }

  if (query.error) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>{t("accounts.historicalValues")}</AlertTitle>
        <AlertDescription>
          {query.error instanceof Error ? query.error.message : t("accounts.unableLoadUnresolved")}
        </AlertDescription>
      </Alert>
    );
  }

  if (rows.length === 0) {
    return (
      <Alert>
        <CheckCircle2 className="h-4 w-4" />
        <AlertTitle>{t("accounts.openingAcquisition")}</AlertTitle>
        <AlertDescription>{t("accounts.noUnresolvedLedger")}</AlertDescription>
      </Alert>
    );
  }

  return (
    <Card data-testid="historical-opening-resolver">
      <CardHeader>
        <CardTitle className="text-base">{t("accounts.resolveHistorical")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{t("accounts.manualReviewRequired")}</AlertTitle>
          <AlertDescription>{t("accounts.chooseCurrency")}</AlertDescription>
        </Alert>

        <div className="overflow-x-auto rounded-md border">
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>{t("accounts.type")}</TableHead>
                <TableHead>{t("accounts.name")}</TableHead>
                <TableHead>{t("accounts.originalRawAmount")}</TableHead>
                <TableHead>{t("accounts.currency")}</TableHead>
                <TableHead>{t("accounts.historicalRate")}</TableHead>
                <TableHead className="text-end">{t("accounts.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const key = `${row.entity_type}:${row.id}`;
                const draft = drafts[key] || { currency: "USD" as const, historicalRate: "" };
                const isSaving =
                  mutation.isPending &&
                  mutation.variables?.row.entity_type === row.entity_type &&
                  mutation.variables?.row.id === row.id;
                const invalidRate =
                  draft.currency !== "USD" &&
                  (!draft.historicalRate ||
                    !Number.isFinite(Number(draft.historicalRate)) ||
                    Number(draft.historicalRate) <= 0);
                return (
                  <TableRow key={key}>
                    <TableCell className="capitalize">
                      {row.entity_type === "fixedAsset" ? t("accounts.fixedAsset") : row.entity_type}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.code || `#${row.id}`} · {row.side}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono">{Number(row.raw_amount || 0).toLocaleString()}</TableCell>
                    <TableCell className="min-w-[120px]">
                      <Select
                        value={draft.currency}
                        onValueChange={(currency) => {
                          if (currency !== "USD" && currency !== displayCurrency) return;
                          if (currency !== "USD" && currency !== "CFA" && currency !== "ZMW") return;
                          setDrafts((current) => ({ ...current, [key]: { ...draft, currency } }));
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USD">USD</SelectItem>
                          {displayCurrency === "CFA" && <SelectItem value="CFA">CFA</SelectItem>}
                          {displayCurrency === "ZMW" && <SelectItem value="ZMW">{t("accounts.zmwKwacha")}</SelectItem>}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="min-w-[170px]">
                      {draft.currency !== "USD" ? (
                        <div className="space-y-1">
                          <Label className="sr-only">
                            {tNode("accounts.historicalPerUsdRate", { currency: draft.currency })}
                          </Label>
                          <NumericInput
                            min="0.0000000001"
                            step="0.0000000001"
                            placeholder="e.g. 600"
                            value={draft.historicalRate}
                            onChange={(event) =>
                              setDrafts((current) => ({
                                ...current,
                                [key]: { ...draft, historicalRate: event.target.value },
                              }))
                            }
                          />
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">1.0000000000</span>
                      )}
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        size="sm"
                        disabled={isSaving || invalidRate || !rowKeys.has(key)}
                        onClick={() => mutation.mutate({ row, draft })}
                      >
                        {isSaving && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                        {t("accounts.resolve")}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
