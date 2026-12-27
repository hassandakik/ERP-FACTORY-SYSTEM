// Extracted from ./AccountingOpenItems.tsx
import { defined } from "@shared/defined";
import { useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import type { Domain, Result } from "./accountingOpenItemsTypes";
import { accountingOpenItemsText as t, accountingOpenItemsText } from "@/i18n/catalog/accounting-open-items";

async function fetchView(url: string): Promise<Result> {
  const response = await fetch(url, { credentials: "include" });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(body?.message || accountingOpenItemsText("accounting-open-items.reconciliationCouldNotBe"));
  return body as Result;
}

export function useAccountingOpenItemsData() {
  const [path] = useLocation();
  const isFactory = path.startsWith("/factory/");
  const isProperties = path.startsWith("/properties/");
  const options: Domain[] = isProperties
    ? ["rentals"]
    : isFactory
      ? ["customer", "factory_supplier", "rentals"]
      : ["customer", "supplier", "rentals"];
  const [domain, setDomain] = useState<Domain>(isProperties ? "rentals" : "customer");
  const [partyId, setPartyId] = useState("");
  const [asOfDate, setAsOfDate] = useState("");
  const [chargeId, setChargeId] = useState("");
  const [settlementId, setSettlementId] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const requestRef = useRef<{ payload: string; key: string } | null>(null);
  const client = useQueryClient();
  const rentalModule = isProperties ? "PROPERTIES" : isFactory ? "FACTORY" : "ERP";
  const id = Number(partyId);
  const ready = Number.isSafeInteger(id) && id > 0;
  const url = useMemo(() => {
    if (!ready) return null;
    const q = new URLSearchParams();
    if (asOfDate) q.set("asOfDate", asOfDate);
    if (domain === "rentals") {
      q.set("module", rentalModule);
      q.set("contractId", String(id));
      return "/api/accounting/open-items/rentals?" + q.toString();
    }
    q.set("domain", domain);
    q.set("partyId", String(id));
    return "/api/accounting/open-items?" + q.toString();
  }, [ready, domain, rentalModule, id, asOfDate]);
  const query = useQuery<Result>({
    queryKey: ["/api/accounting/open-items/view", url],
    queryFn: () => fetchView(defined(url, "open items URL")),
    enabled: !!url,
    retry: false,
  });
  const apply = useSaveAction({
    mutationFn: async () => {
      const payload = {
        domain,
        partyId: id,
        chargeEntryId: Number(chargeId),
        settlementEntryId: Number(settlementId),
        amount,
        reason: reason || null,
      };
      const fingerprint = JSON.stringify(payload);
      const key = requestRef.current?.payload === fingerprint ? requestRef.current.key : crypto.randomUUID();
      requestRef.current = { payload: fingerprint, key };
      const response = await apiRequest("POST", "/api/accounting/open-items/matches", {
        ...payload,
        idempotencyKey: key,
      });
      return response.json();
    },
    success: t("accounting-open-items.entriesMatched"),
    onSaved: () => {
      requestRef.current = null;
      void client.invalidateQueries({ queryKey: ["/api/accounting/open-items/view"] });
    },
    errorTitle: t("accounting-open-items.matchingRefused"),
  });
  const unmatch = useSaveAction({
    mutationFn: async (matchId: number) => {
      const response = await apiRequest("POST", `/api/accounting/open-items/matches/${matchId}/void`, {
        reason: `Unmatch open item allocation #${matchId}`,
      });
      return response.json();
    },
    success: t("accounting-open-items.matchCancelled"),
    onSaved: () => {
      void client.invalidateQueries({ queryKey: ["/api/accounting/open-items/view"] });
    },
    errorTitle: t("accounting-open-items.cancellationRefused"),
  });
  return {
    isFactory,
    isProperties,
    options,
    domain,
    setDomain,
    partyId,
    setPartyId,
    asOfDate,
    setAsOfDate,
    chargeId,
    setChargeId,
    settlementId,
    setSettlementId,
    amount,
    setAmount,
    reason,
    setReason,
    rentalModule,
    ready,
    query,
    apply,
    unmatch,
  };
}
