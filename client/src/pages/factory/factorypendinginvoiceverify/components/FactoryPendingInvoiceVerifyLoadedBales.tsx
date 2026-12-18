import type { LoadedGroup } from "../types";
// Extracted from ./FactoryPendingInvoiceVerifyDetailCard.tsx
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtNum } from "../utils";
import type { VerificationSummary } from "@/pages/factory/factorypendinginvoiceverify/types";
import { type Model } from "./FactoryPendingInvoiceVerifyComparisonSection";

export function FactoryPendingInvoiceVerifyLoadedBales({
  verification,
  isAdminOrOwner,
  navigate,
}: {
  verification: VerificationSummary | undefined;
  isAdminOrOwner: boolean;
  navigate: { model: Model }["model"]["navigate"];
}) {
  return (
    <div>
      <h3 className="font-semibold text-sm mb-3" data-testid="text-loaded-header">
        Loaded Bales
      </h3>
      {verification?.loadedItems && verification.loadedItems.length > 0 ? (
        <Table
          mobileLayout="cards"
          wrapperClassName="max-h-(--workspace-table-max-height) overflow-auto max-sm:max-h-none max-sm:overflow-visible"
        >
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <TableHead>Article</TableHead>
              <TableHead>Product</TableHead>
              <TableHead className="text-end">Qty</TableHead>
              <TableHead className="text-end">Weight (kg)</TableHead>
              {isAdminOrOwner && (
                <TableHead className="text-end">
                  {verification.loadedItems.some((g) => g.pricingMode === "per_kg") ? "Price/KG" : "Price"}
                </TableHead>
              )}
              {isAdminOrOwner && <TableHead className="text-end">Total Price</TableHead>}
              <TableHead className="text-end text-teal-500 dark:text-teal-400">Stock</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {verification.loadedItems.map((group, i) => {
              const isPerKg = group.pricingMode === "per_kg";
              const pkgRate = group.pricePerKg || 0;
              // For per-kg: derive rate from actual bale prices if available,
              // otherwise fall back to the proforma's price_per_kg so the
              // column never shows 0 when bales were loaded before repricing.

              const unitRate = calculateGroupRate(isPerKg, group, pkgRate);
              const displayTotal =
                isPerKg && group.totalPrice === 0 && pkgRate > 0 && group.totalWeight > 0
                  ? pkgRate * group.totalWeight
                  : group.totalPrice;
              return (
                <TableRow key={i} data-testid={`row-loaded-${group.articleCode}`}>
                  <TableCell className="font-mono text-sm" data-testid={`text-loaded-article-${group.articleCode}`}>
                    {group.articleCode}
                  </TableCell>
                  <TableCell className="text-sm">{group.productName}</TableCell>
                  <TableCell className="text-end font-mono">{group.qty}</TableCell>
                  <TableCell className="text-end font-mono">{fmtNum(group.totalWeight || 0)}</TableCell>
                  {isAdminOrOwner && <TableCell className="text-end font-mono">{fmtNum(unitRate)}</TableCell>}
                  {isAdminOrOwner && (
                    <TableCell className="text-end font-mono font-semibold">{fmtNum(displayTotal)}</TableCell>
                  )}
                  <TableCell
                    className="text-end font-mono text-teal-600 dark:text-teal-400"
                    data-testid={`text-loaded-stock-${group.articleCode}`}
                  >
                    {(group.stockQty ?? 0) > 0 ? (
                      <button
                        className="underline underline-offset-2 cursor-pointer hover-elevate rounded-sm px-0.5 text-teal-600 dark:text-teal-400 font-medium"
                        onClick={() => {
                          const p = new URLSearchParams({
                            articleCode: group.articleCode,
                            productName: group.productName,
                            back: window.location.pathname + window.location.search,
                          });
                          navigate(`/factory/stock-bale-list?${p}`);
                        }}
                        data-testid={`button-loaded-stock-detail-${group.articleCode}`}
                      >
                        {group.stockQty}
                      </button>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="text-no-loaded">
          No loaded bales
        </p>
      )}
    </div>
  );
}

function calculateGroupRate(isPerKg: boolean, group: LoadedGroup, pkgRate: number) {
  return isPerKg
    ? group.totalPrice > 0 && group.totalWeight > 0
      ? group.totalPrice / group.totalWeight
      : pkgRate
    : parseFloat(group.pricePerBale || "0") ||
        (group.totalPrice > 0 && group.qty > 0 ? group.totalPrice / group.qty : 0);
}
