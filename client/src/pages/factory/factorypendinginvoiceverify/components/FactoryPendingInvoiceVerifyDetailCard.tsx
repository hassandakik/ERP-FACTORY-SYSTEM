import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ComparisonItem } from "../types";
import { fmtNum } from "../utils";
import {
  FactoryPendingInvoiceVerifyComparisonSection,
  type Model,
} from "./FactoryPendingInvoiceVerifyComparisonSection";
import { FactoryPendingInvoiceVerifyLoadedBales } from "./FactoryPendingInvoiceVerifyLoadedBales";

export function FactoryPendingInvoiceVerifyDetailCard({ model }: { model: Model }) {
  const { navigate, statusFilter, setStatusFilter, verification, isAdminOrOwner, getStatusBadge } = model;
  return (
    <Card className="mb-6">
      <FactoryPendingInvoiceVerifyComparisonSection
        model={model}
        verification={verification}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
      />
      <CardContent>
        {(() => {
          const comparisonMap = new Map<string, ComparisonItem>();
          (verification?.comparison || []).forEach((c) => comparisonMap.set(c.articleCode, c));

          // Keep the left mismatch table's Stock column consistent with
          // the Loaded Bales table. Extra loaded items are not proforma
          // lines, so their stock comes from the loaded-item summary.
          const loadedStockMap = new Map(
            (verification?.loadedItems || []).map((group) => [group.articleCode, group.stockQty ?? 0])
          );

          // Proforma lines that are not a perfect match
          const mismatchedProformaLines = (verification?.proformaLines || []).filter((line) => {
            const cmp = comparisonMap.get(line.articleCode);
            return !cmp || cmp.status !== "MATCH";
          });

          // Items loaded but never requested in the proforma
          const proformaCodes = new Set((verification?.proformaLines || []).map((l) => l.articleCode));
          const loadedNotRequested = (verification?.comparison || []).filter(
            (c) => c.status === "LOADED_NOT_IN_PROFORMA" && !proformaCodes.has(c.articleCode)
          );

          type LeftRow =
            | {
                kind: "proforma";
                line: (typeof mismatchedProformaLines)[0];
                status: ComparisonItem["status"] | undefined;
              }
            | { kind: "extra"; cmp: ComparisonItem };

          const statusSortOrder = (s: string | undefined) => {
            if (s === "OVER_LOADED") return 0;
            if (s === "UNDER_LOADED") return 1;
            if (s === "LOADED_NOT_IN_PROFORMA") return 2;
            return 3;
          };

          const allLeftRows: LeftRow[] = [
            ...mismatchedProformaLines.map((line) => ({
              kind: "proforma" as const,
              line,
              status: comparisonMap.get(line.articleCode)?.status,
            })),
            ...loadedNotRequested.map((cmp) => ({ kind: "extra" as const, cmp })),
          ]
            .sort((a, b) => {
              const sa = a.kind === "proforma" ? a.status : a.cmp.status;
              const sb = b.kind === "proforma" ? b.status : b.cmp.status;
              return statusSortOrder(sa) - statusSortOrder(sb);
            })
            .filter((row) => {
              if (statusFilter.size === 0) return true;
              const s = row.kind === "proforma" ? row.status : row.cmp.status;
              return s ? statusFilter.has(s) : false;
            });

          const getProformaRowClass = (articleCode: string) => {
            const cmp = comparisonMap.get(articleCode);
            if (!cmp) return "";
            if (cmp.status === "UNDER_LOADED" || cmp.status === "MISSING_FROM_LOADED") return "bg-destructive-soft";
            if (cmp.status === "OVER_LOADED") return "bg-success-soft";
            return "";
          };

          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <h3 className="font-semibold text-sm mb-3" data-testid="text-proforma-header">
                  Container Expected{" "}
                  <span className="text-muted-foreground font-normal">
                    (including container-only additions · mismatches only)
                  </span>
                </h3>
                {allLeftRows.length > 0 ? (
                  <Table
                    mobileLayout="cards"
                    wrapperClassName="max-h-(--workspace-table-max-height) overflow-auto max-sm:max-h-none max-sm:overflow-visible"
                  >
                    <TableHeader className="sticky top-0 z-30 bg-background">
                      <TableRow>
                        <TableHead>Article</TableHead>
                        <TableHead>Product</TableHead>
                        <TableHead className="text-end">Expected</TableHead>
                        <TableHead className="text-end">Loaded</TableHead>
                        <TableHead className="text-end">Remaining</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-end">Stock</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allLeftRows.map((row, i) => {
                        if (row.kind === "extra") {
                          const { cmp } = row;
                          const stockQty = cmp.stockQty ?? loadedStockMap.get(cmp.articleCode) ?? 0;
                          return (
                            <TableRow
                              key={`extra-${cmp.articleCode}`}
                              className="bg-warning-soft"
                              data-testid={`row-proforma-${cmp.articleCode}`}
                            >
                              <TableCell className="font-mono text-sm">{cmp.articleCode}</TableCell>
                              <TableCell className="text-sm">{cmp.productName}</TableCell>
                              <TableCell className="text-end font-mono text-muted-foreground">0</TableCell>
                              <TableCell className="text-end font-mono">{cmp.loadedQty}</TableCell>
                              <TableCell className="text-end font-mono">
                                <span className="text-warning-soft-foreground font-medium">
                                  +{fmtNum(cmp.loadedQty)}
                                </span>
                              </TableCell>
                              <TableCell>{getStatusBadge(cmp.status)}</TableCell>
                              <TableCell className="text-end font-mono" data-testid={`text-stock-${cmp.articleCode}`}>
                                {stockQty > 0 ? (
                                  <button
                                    className="underline underline-offset-2 cursor-pointer hover-elevate rounded-sm px-0.5 text-foreground font-medium"
                                    onClick={() => {
                                      const p = new URLSearchParams({
                                        articleCode: cmp.articleCode,
                                        productName: cmp.productName,
                                        back: window.location.pathname + window.location.search,
                                      });
                                      navigate(`/factory/stock-bale-list?${p}`);
                                    }}
                                    data-testid={`button-stock-detail-${cmp.articleCode}`}
                                  >
                                    {stockQty}
                                  </button>
                                ) : (
                                  <span className="text-muted-foreground">0</span>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        }

                        const { line } = row;
                        const cmp = comparisonMap.get(line.articleCode);
                        const loaded = cmp?.loadedQty ?? 0;
                        const remaining = line.expectedQty - loaded;
                        return (
                          <TableRow
                            key={i}
                            className={getProformaRowClass(line.articleCode)}
                            data-testid={`row-proforma-${line.articleCode}`}
                          >
                            <TableCell
                              className="font-mono text-sm"
                              data-testid={`text-proforma-article-${line.articleCode}`}
                            >
                              {line.articleCode}
                            </TableCell>
                            <TableCell className="text-sm">{line.productName}</TableCell>
                            <TableCell className="text-end font-mono">{fmtNum(Number(line.expectedQty))}</TableCell>
                            <TableCell className="text-end font-mono">{loaded}</TableCell>
                            <TableCell className="text-end font-mono">
                              {remaining > 0 ? (
                                <span className="text-destructive-soft-foreground font-medium">
                                  {fmtNum(remaining)}
                                </span>
                              ) : remaining < 0 ? (
                                <span className="text-success-soft-foreground font-medium">
                                  +{fmtNum(Math.abs(remaining))}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">0</span>
                              )}
                            </TableCell>
                            <TableCell>{cmp ? getStatusBadge(cmp.status) : null}</TableCell>
                            <TableCell className="text-end font-mono" data-testid={`text-stock-${line.articleCode}`}>
                              {(line.stockQty ?? 0) > 0 ? (
                                <button
                                  className="underline underline-offset-2 cursor-pointer hover-elevate rounded-sm px-0.5 text-foreground font-medium"
                                  onClick={() => {
                                    const p = new URLSearchParams({
                                      articleCode: line.articleCode,
                                      productName: line.productName,
                                      back: window.location.pathname + window.location.search,
                                    });
                                    navigate(`/factory/stock-bale-list?${p}`);
                                  }}
                                  data-testid={`button-stock-detail-${line.articleCode}`}
                                >
                                  {line.stockQty}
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
                  <p className="text-sm text-muted-foreground" data-testid="text-no-proforma-mismatches">
                    All expected container items matched - no mismatches
                  </p>
                )}
              </div>

              <FactoryPendingInvoiceVerifyLoadedBales
                verification={verification}
                isAdminOrOwner={isAdminOrOwner}
                navigate={navigate}
              />
            </div>
          );
        })()}
      </CardContent>
    </Card>
  );
}
