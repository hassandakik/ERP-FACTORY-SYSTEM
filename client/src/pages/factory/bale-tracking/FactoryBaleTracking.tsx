import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { Search, ScanLine } from "lucide-react";
import { FactoryBaleTrackingDetailsCard, STATUS_CONFIG, type BaleSearchResult } from "./FactoryBaleTrackingDetailsCard";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export default function FactoryBaleTracking() {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const mhd = useFactoryMhdView();
  const [, navigate] = useLocation();
  const { data: me } = useQuery<{ role: string }>({ queryKey: [API.auth.me.path] });
  const isDeveloper = hasRolePermission(me?.role, "system.developer");

  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BaleSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function doSearch(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setSubmitted(trimmed);
    try {
      const res = await fetch(`/api/factory/bale-search?q=${encodeURIComponent(trimmed)}`, { credentials: "include" });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.message || t("factory-stock.notFound"));
      }
      setResult(await res.json());
    } catch (e) {
      setError(getErrorDetails(e).message || t("factory-stock.searchFailed"));
    } finally {
      setLoading(false);
    }
  }

  function handleKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") void doSearch(query);
  }

  const statusCfg = result ? STATUS_CONFIG[result.status] || STATUS_CONFIG.IN_STOCK : null;
  const baleInfo =
    result?.bale ??
    (result?.dispatch
      ? {
          referenceNumber: result.dispatch.batchNumber,
          articleCode: result.dispatch.articleCode || "",
          productName: result.dispatch.productName || "",
          weightKg: result.dispatch.weightKg,
          status: result.status,
        }
      : null);

  if (me && !isDeveloper) {
    return (
      <div className="mx-auto max-w-2xl space-y-5 p-3 sm:p-4">
        <PageHeader title={t("factory-stock.baleTracking")} />
        <Card>
          <CardContent className="pt-6 pb-6 text-center text-muted-foreground">
            {t("factory-stock.youDoNotHave")}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-3 sm:p-4" data-testid="factory-bale-tracking-page">
      <PageHeader title={t("factory-stock.baleTracking")} />

      {/* Search box */}
      <Card>
        <CardContent className="pt-4 pb-4">
          <p className="text-sm text-muted-foreground mb-3">{t("factory-stock.enterABaleReference")}</p>
          <div className="flex flex-col gap-2 min-[420px]:flex-row">
            <div className="relative min-w-0 flex-1">
              <ScanLine className="absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={inputRef}
                className="ps-9"
                placeholder={t("factory-stock.baleReferenceEG")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKey}
                autoFocus
                data-testid="input-bale-search"
              />
            </div>
            <Button
              onClick={voidAsync(() => doSearch(query))}
              disabled={loading || !query.trim()}
              className="w-full min-[420px]:w-auto"
              data-testid="button-search-bale"
            >
              <Search className="w-4 h-4 me-1.5" />
              {t("factory-stock.search")}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Loading */}
      {loading && <CardCard />}

      {/* Error */}
      {!loading && error && (
        <Card>
          <CardContent className="pt-4">
            <p className="wrap-break-word text-sm text-muted-foreground">
              {tNode("factory-stock.baleWasNotFound", {
                submitted: <span className="break-all font-mono font-semibold text-foreground">{submitted}</span>,
              })}
            </p>
            <p className="text-xs text-muted-foreground mt-1">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* Result */}
      {!loading && result && statusCfg && (
        <FactoryBaleTrackingDetailsCard
          statusCfg={statusCfg}
          submitted={submitted}
          baleInfo={baleInfo}
          mhd={mhd}
          result={result}
          navigate={navigate}
        />
      )}
    </div>
  );
}

function CardCard() {
  return (
    <Card>
      <CardContent className="pt-4 space-y-3">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </CardContent>
    </Card>
  );
}
