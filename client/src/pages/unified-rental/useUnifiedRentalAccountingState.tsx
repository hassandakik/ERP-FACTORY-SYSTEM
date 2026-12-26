import { ErrorText } from "@/components/error-help/ErrorText";
import { LabelledInput, LabelledNumericInput } from "@/components/ui/labelled-input";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./UnifiedRentalAccounting.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Mod, Contracts, Detail, Category } from "./useUnifiedRentalAccountingStateTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedRentalCatalog, unifiedRentalText } from "@/i18n/catalog/unified-rental";
export type { Payment, Guarantee, Expense } from "./useUnifiedRentalAccountingStateTypes";

const CATEGORIES: Category[] = [
  "maintenance",
  "repairs",
  "utilities",
  "insurance",
  "property_tax",
  "other_property_cost",
];

async function get<T>(u: string): Promise<T> {
  const res = await fetch(u, { credentials: "include" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? unifiedRentalText("unified-rental.rentalAccountingUnavailable"));
  return data as T;
}

export const name = (v: string) => v.replaceAll("_", " ").replace(/\b\w/g, (x) => x.toUpperCase());

/** Why the link was not cancelled. */
const cannotCancelMessage = (e: Error) => ({
  title: unifiedRentalText("unified-rental.cannotCancelLink"),
  description: e.message,
  variant: "destructive" as const,
});

/** Why the expense was not attributed. */
const allocationRefusedMessage = (e: Error) => ({
  title: unifiedRentalText("unified-rental.allocationRefused"),
  description: e.message,
  variant: "destructive" as const,
});

/** The expense now counts against the contract. */
const expenseAttributedMessage = () => ({
  title: unifiedRentalText("unified-rental.expenseAttributed"),
  description: unifiedRentalText("unified-rental.voucherAndItsLedger"),
});

/** The voucher itself stays. */
const linkCancelledMessage = () => ({
  title: unifiedRentalText("unified-rental.expenseLinkCancelled"),
  description: unifiedRentalText("unified-rental.originalFinancialVoucherPreser"),
});

export function useUnifiedRentalAccountingState() {
  const [path] = useLocation();
  const mod: Mod = path.startsWith("/factory/") ? "FACTORY" : path.startsWith("/properties/") ? "PROPERTIES" : "ERP";
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const { toast } = useToast();
  const client = useQueryClient();
  const [id, setId] = useState("");
  const [asOf, setAsOf] = useState("");
  const [category, setCategory] = useState<Category>("maintenance");
  const [voucher, setVoucher] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [showPayments, setShowPayments] = useState(false);
  const list = useQuery<Contracts>({
    queryKey: ["/api/accounting/rentals/contracts", companyId, mod],
    queryFn: () => get("/api/accounting/rentals/contracts?module=" + mod),
    enabled: !!companyId,
    retry: false,
  });
  const selectedId = Number(id);
  const active = Number.isSafeInteger(selectedId) && selectedId > 0;
  const detail = useQuery<Detail>({
    queryKey: ["/api/accounting/rentals/contracts", companyId, mod, id, asOf],
    queryFn: () =>
      get(`/api/accounting/rentals/contracts/${selectedId}?module=${mod}${asOf ? "&asOfDate=" + asOf : ""}`),
    enabled: !!companyId && active,
    retry: false,
  });
  const post = useMutation({
    mutationFn: async () => {
      if (!active) throw new Error(unifiedRentalText("unified-rental.chooseAContract"));
      const r = await apiRequest("POST", "/api/accounting/rentals/expense-links", {
        module: mod,
        contractId: selectedId,
        voucherId: Number(voucher),
        category,
        amountUsd: amount,
        clientRequestKey: requestId,
        note: note.trim() || null,
      });
      return r.json();
    },
    onSuccess: async () => {
      toast(expenseAttributedMessage());
      setVoucher("");
      setAmount("");
      setNote("");
      setRequestId(crypto.randomUUID());
      await client.invalidateQueries({ queryKey: ["/api/accounting/rentals/contracts"] });
    },
    onError: (e: Error) => toast(allocationRefusedMessage(e)),
  });
  const voidLink = useMutation({
    mutationFn: async (linkId: number) => {
      const r = await apiRequest("POST", `/api/accounting/rentals/expense-links/${linkId}/void`, {
        reason: `Remove rental expense allocation #${linkId}`,
      });
      return r.json();
    },
    onSuccess: async () => {
      toast(linkCancelledMessage());
      await client.invalidateQueries({ queryKey: ["/api/accounting/rentals/contracts"] });
    },
    onError: (e: Error) => toast(cannotCancelMessage(e)),
  });
  const voucherLink = (n: number) =>
    mod === "FACTORY"
      ? `/factory/voucher-detail/${n}`
      : mod === "PROPERTIES"
        ? `/properties/voucher-detail/${n}`
        : `/voucher-detail/${n}`;
  const totals = detail.data?.totals;
  return {
    amount,
    asOf,
    category,
    detail,
    id,
    list,
    note,
    post,
    setAmount,
    setAsOf,
    setCategory,
    setId,
    setNote,
    setRequestId,
    setShowPayments,
    setVoucher,
    showPayments,
    totals,
    voidLink,
    voucher,
    voucherLink,
  };
}

export function UnifiedRentalAccountingSection({
  amount,
  category,
  note,
  setAmount,
  setCategory,
  setNote,
  setRequestId,
  setVoucher,
  voucher,
}: Pick<
  ReturnType<typeof useUnifiedRentalAccountingState>,
  "amount" | "category" | "note" | "setAmount" | "setCategory" | "setNote" | "setRequestId" | "setVoucher" | "voucher"
>) {
  const { t } = useModuleTranslation(unifiedRentalCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <LabelledNumericInput
        wrapperClassName=""
        label={t("unified-rental.postedVoucherId")}
        min="1"
        value={voucher}
        onChange={(e) => {
          setVoucher(e.target.value);
          setRequestId(crypto.randomUUID());
        }}
        placeholder={t("unified-rental.voucherId")}
      />
      <LabelledInput
        wrapperClassName=""
        label={t("unified-rental.allocatedUsdBaseAmount")}
        value={amount}
        onChange={(e) => {
          setAmount(e.target.value);
          setRequestId(crypto.randomUUID());
        }}
        placeholder="e.g. 125.00"
      />
      <div>
        <Label>{t("unified-rental.expenseCategory")}</Label>
        <Select
          value={category}
          onValueChange={(value) => {
            setCategory(value as Category);
            setRequestId(crypto.randomUUID());
          }}
        >
          <SelectTrigger className="h-10 w-full text-sm" aria-label={t("unified-rental.expenseCategory")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CATEGORIES.map((c) => (
              <SelectItem value={c} key={c}>
                {name(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <LabelledInput
        wrapperClassName="sm:col-span-3"
        label={t("unified-rental.explanationPropertyWorkDetails")}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setRequestId(crypto.randomUUID());
        }}
        placeholder={t("unified-rental.optionalExpenseAttributionNote")}
      />
    </div>
  );
}

export function UnifiedRentalAccountingCardSection({
  asOf,
  detail,
  id,
  list,
  setAsOf,
  setId,
}: Pick<ReturnType<typeof useUnifiedRentalAccountingState>, "asOf" | "detail" | "id" | "list" | "setAsOf" | "setId">) {
  const { t } = useModuleTranslation(unifiedRentalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("unified-rental.rentalContract")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="rent-accounting-contract">{t("unified-rental.unitTenant")}</Label>
          <Select value={id || "__none__"} onValueChange={(value) => setId(value === "__none__" ? "" : value)}>
            <SelectTrigger id="rent-accounting-contract" className="h-10 w-full text-sm">
              <SelectValue placeholder={t("unified-rental.selectContract")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t("unified-rental.selectContract")}</SelectItem>
              {(list.data?.contracts ?? []).map((c) => (
                <SelectItem value={String(c.id)} key={c.id}>
                  #{c.id} · {c.locationGroup}/{c.unitNumber} · {c.tenantName} ({c.currency}, {c.status},{" "}
                  {c.perspective ?? t("unified-rental.lease")})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="rent-accounting-date">{t("unified-rental.asOfDate")}</Label>
          <BrowseDateNavigation value={asOf} onChange={setAsOf} scopeKey={`rental-accounting:${id}`}>
            <Input id="rent-accounting-date" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </BrowseDateNavigation>
        </div>
        {list.isError && <ErrorText className="text-destructive text-sm">{(list.error as Error).message}</ErrorText>}
        <div className="sm:col-span-3">
          <Button
            variant="outline"
            onClick={() => {
              if (id) void detail.refetch();
              void list.refetch();
            }}
            disabled={detail.isFetching}
          >
            {t("unified-rental.refreshRentalAccounts")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
