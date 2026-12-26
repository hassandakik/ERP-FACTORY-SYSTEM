import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, ArrowLeftRight, Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { useMergeBaleProductsState } from "./useMergeBaleProductsState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

const BACK_BUTTON = {
  get "aria-label"() {
    return factoryStockText("factory-stock.back");
  },
  "data-testid": "button-back",
};

type MergeState = ReturnType<typeof useMergeBaleProductsState>;
type MergeCompleteCardProps = Pick<MergeState, "reset" | "navigate"> & { result: NonNullable<MergeState["result"]> };

export default function MergeBaleProducts() {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const {
    navigate,
    step,
    setStep,
    search,
    setSearch,
    selected,
    setSelected,
    targetId,
    setTargetId,
    result,
    isLoading,
    isError,
    error,
    refetch,
    mergeMutation,
    reset,
    filteredProducts,
    selectedProducts,
    canProceed,
    target,
    sources,
  } = useMergeBaleProductsState();
  const renderProducts = () =>
    isLoading ? (
      <div className="space-y-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    ) : isError ? (
      <div className="rounded-md border p-6 text-center space-y-2">
        <p className="text-sm text-muted-foreground">
          {(error as Error)?.message || t("factory-stock.failedToLoadProducts")}
        </p>
        <Button variant="outline" size="sm" onClick={voidAsync(() => refetch())}>
          {t("factory-stock.tryAgain")}
        </Button>
      </div>
    ) : filteredProducts.length === 0 ? (
      <div className="rounded-md border p-8 text-center text-sm text-muted-foreground">
        {search ? t("factory-stock.noProductsMatchYour") : t("factory-stock.noBaleProductsFound")}
      </div>
    ) : (
      <div className="rounded-md border divide-y max-h-[50vh] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
        {filteredProducts.map((p) => {
          const isChecked = selected.has(p.id);
          return (
            <label
              key={p.id}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 cursor-pointer hover-elevate",
                isChecked && "bg-muted/40"
              )}
              data-testid={`checkbox-merge-${p.id}`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => {
                  const next = new Set(selected);
                  if (isChecked) {
                    next.delete(p.id);
                    if (targetId === p.id) setTargetId(null);
                  } else {
                    next.add(p.id);
                  }
                  setSelected(next);
                }}
                className="h-4 w-4 shrink-0 accent-primary"
              />
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium">{p.name}</span>
                {!p.active && (
                  <span className="ms-1.5 text-xs text-muted-foreground">{t("factory-stock.inactive2")}</span>
                )}
                <div className="text-xs text-muted-foreground">
                  {p.code}
                  {p.articleCode ? ` · ${p.articleCode}` : ""}
                </div>
              </div>
              <div className="text-end shrink-0 text-xs text-muted-foreground">
                <div>{tNode("factory-stock.inStock2", { inStockBales: p.inStockBales || 0 })}</div>
                <div>{tNode("factory-stock.total4", { totalBales: p.totalBales || 0 })}</div>
              </div>
            </label>
          );
        })}
      </div>
    );
  const renderBadge = () => (
    <div className="space-y-3 text-sm">
      <div className="rounded-md border p-3 space-y-1">
        <div className="text-xs text-muted-foreground mb-1">{t("factory-stock.keepingPrimary")}</div>
        <div className="font-semibold">{target?.name}</div>
        <div className="text-muted-foreground">
          {tNode("factory-stock.inStockTotalBales", {
            code: target?.code,
            value: target?.articleCode ? ` · ${target.articleCode}` : "",
            inStockBales: target?.inStockBales || 0,
            totalBales: target?.totalBales || 0,
          })}
        </div>
      </div>
      <div className="space-y-1">
        <div className="text-xs text-muted-foreground">
          {tNode("factory-stock.mergingIntoPrimaryProducts", { count: sources.length })}
        </div>
        {sources.map((p) => (
          <div key={p.id} className="rounded-md border p-2 flex items-center justify-between gap-2 flex-wrap">
            <div>
              <span className="font-medium">{p.name}</span>
              <span className="text-muted-foreground text-xs ms-2">
                {p.code}
                {p.articleCode ? ` · ${p.articleCode}` : ""}
              </span>
            </div>
            <Badge variant="secondary">{tNode("factory-stock.inStock2", { inStockBales: p.inStockBales || 0 })}</Badge>
          </div>
        ))}
      </div>
      <div className="text-muted-foreground">
        {sources.reduce((s, p) => s + parseInt(p.totalBales || "0"), 0)}{" "}
        {tNode("factory-stock.baleSTotalWill", { name: <strong>{target?.name}</strong> })}
      </div>
    </div>
  );
  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      {/* Header */}
      <MergeBaleProductsSection navigate={navigate} />

      {/* Done */}
      {step === "done" && result ? (
        <MergeCompleteCard result={result} reset={reset} navigate={navigate} />
      ) : step === "confirm" ? (
        /* Confirm step */
        <div className="space-y-4">
          <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 text-sm text-warning-soft-foreground">
            {t("factory-stock.thisCannotBeUndone")}
          </div>
          {renderBadge()}

          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setStep("select")}
              disabled={mergeMutation.isPending}
              data-testid="button-merge-back"
            >
              {t("factory-stock.back")}
            </Button>
            <Button
              onClick={() => {
                if (targetId == null) return;
                const sourceIds = Array.from(selected).filter((id) => id !== targetId);
                mergeMutation.mutate({ targetId, sourceIds });
              }}
              disabled={mergeMutation.isPending}
              data-testid="button-merge-confirm"
            >
              {mergeMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 me-2 animate-spin" />
                  {t("factory-stock.merging")}
                </>
              ) : (
                <>
                  <ArrowLeftRight className="h-4 w-4 me-2" />
                  {t("factory-stock.confirmMerge")}
                </>
              )}
            </Button>
          </div>
        </div>
      ) : (
        /* Select step */
        <div className="space-y-4">
          <SearchField
            placeholder={t("factory-stock.searchByNameCode")}
            value={search}
            onValueChange={setSearch}
            data-testid="input-merge-search"
          />

          {/* Product list */}
          {renderProducts()}

          {/* Pick primary when 2+ selected */}
          {selectedProducts.length >= 2 && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground font-medium">
                {tNode("factory-stock.chooseWhichToKeep", { count: selectedProducts.length })}
              </p>
              {selectedProducts.map((p) => {
                const isTarget = targetId === p.id;
                return (
                  <button
                    key={p.id}
                    className={cn(
                      "w-full flex items-center gap-3 rounded-md border px-3 py-2 text-start text-sm",
                      isTarget ? "border-primary bg-primary/5" : "hover-elevate"
                    )}
                    onClick={() => setTargetId(p.id)}
                    data-testid={`radio-merge-target-${p.id}`}
                  >
                    <div
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 rounded-full border-2",
                        isTarget ? "border-primary bg-primary" : "border-muted-foreground"
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <span className="font-medium">{p.name}</span>
                      {!p.active && (
                        <span className="ms-1.5 text-xs text-muted-foreground">{t("factory-stock.inactive2")}</span>
                      )}
                      <div className="text-xs text-muted-foreground">
                        {p.code}
                        {p.articleCode ? ` · ${p.articleCode}` : ""}
                      </div>
                    </div>
                    <div className="text-end shrink-0 text-xs text-muted-foreground">
                      <div>{tNode("factory-stock.inStock2", { inStockBales: p.inStockBales || 0 })}</div>
                      <div>{tNode("factory-stock.total4", { totalBales: p.totalBales || 0 })}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {selected.size >= 2 && !targetId && (
            <p className="text-xs text-muted-foreground">{t("factory-stock.pickWhichProductTo")}</p>
          )}

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate("/factory/settings")} data-testid="button-merge-cancel">
              {t("factory-stock.cancel")}
            </Button>
            <Button disabled={!canProceed} onClick={() => setStep("confirm")} data-testid="button-merge-next">
              {t("factory-stock.nextReviewConfirm")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function MergeBaleProductsSection({
  navigate,
}: {
  navigate: ReturnType<typeof useMergeBaleProductsState>["navigate"];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex items-center gap-3">
      <Button variant="ghost" size="icon" onClick={() => navigate("/factory/settings")} {...BACK_BUTTON}>
        <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
      </Button>
      <div>
        <PageHeader title={t("factory-stock.mergeBaleProducts")} icon={<ArrowLeftRight className="h-5 w-5" />} />
        <p className="text-sm text-muted-foreground">{t("factory-stock.selectProductsToCombine")}</p>
      </div>
    </div>
  );
}

function MergeCompleteCard({ result, reset, navigate }: MergeCompleteCardProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="rounded-md border p-6 space-y-4">
      <div className="flex items-center gap-2 text-success-soft-foreground">
        <Check className="h-5 w-5" />
        <p className="font-semibold text-lg">{t("factory-stock.mergeComplete")}</p>
      </div>
      <div className="rounded-md border p-4 space-y-2 text-sm">
        <div>
          <span className="text-muted-foreground">{t("factory-stock.primaryProductKept")} </span>
          <strong>{result.targetName}</strong>
        </div>
        <div>
          <span className="text-muted-foreground">{t("factory-stock.duplicatesDeactivated")} </span>
          <strong>{result.mergedProducts}</strong>
        </div>
        <div>
          <span className="text-muted-foreground">{t("factory-stock.balesReassigned")} </span>
          <strong>{result.movedBales}</strong>
        </div>
      </div>
      <div className="flex gap-2">
        <Button onClick={reset} data-testid="button-merge-again">
          {t("factory-stock.mergeMoreProducts")}
        </Button>
        <Button variant="outline" onClick={() => navigate("/factory/settings")} data-testid="button-merge-done">
          {t("factory-stock.backToSettings")}
        </Button>
      </div>
    </div>
  );
}
