// Extracted from ./MergeHistoryCard.tsx
import { ActionsTableHead } from "@/pages/factory/shared/ActionsTableHead";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { RotateCcw } from "lucide-react";
import type { MergeLogEntry } from "../types";
import type { RefetchOptions } from "@tanstack/query-core";
import type { QueryObserverResult } from "@tanstack/query-core";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function MergeHistoryTable({
  isLoading,
  historicalLoading,
  isError,
  allLogs,
  refetch,
  historicalLogs,
  logs,
  setHistoricalRestoreTarget,
  setUnmergeTarget,
}: {
  isLoading: boolean;
  historicalLoading: boolean;
  isError: boolean;
  allLogs: MergeLogEntry[];
  refetch: (options?: RefetchOptions) => Promise<QueryObserverResult<MergeLogEntry[], Error>>;
  historicalLogs: MergeLogEntry[];
  logs: MergeLogEntry[];
  setHistoricalRestoreTarget: Dispatch<SetStateAction<MergeLogEntry | null>>;
  setUnmergeTarget: Dispatch<SetStateAction<MergeLogEntry | null>>;
}) {
  return (
    <>
      {isLoading || historicalLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : isError && allLogs.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
      ) : allLogs.length === 0 ? (
        <EmptyState title="No merges recorded for this company yet." />
      ) : (
        <>
          {historicalLogs.length > 0 && logs.length === 0 && (
            <p className="text-xs text-muted-foreground mb-3">
              These merges were done before history tracking was added. They were reconstructed from alias records — no
              snapshot is available so they cannot be unmerged automatically.
            </p>
          )}
          {historicalLogs.length > 0 && logs.length > 0 && (
            <p className="text-xs text-muted-foreground mb-3">
              Entries marked <span className="font-medium">Historical</span> were done before history tracking was added
              and cannot be unmerged automatically.
            </p>
          )}
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>Kept item</TableHead>
                <TableHead>Merged away</TableHead>
                <TableHead>Date</TableHead>
                <ActionsTableHead className="w-32" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {allLogs.map((log, idx) => (
                <TableRow key={log.id ?? `hist-${idx}`} data-testid={`row-merge-log-${log.id ?? idx}`}>
                  <TableCell>
                    <p className="font-medium text-sm">{log.keptItemName}</p>
                    <p className="text-xs text-muted-foreground">{log.keptItemCode}</p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium text-sm">{log.mergedItemName}</p>
                    <p className="text-xs text-muted-foreground">{log.mergedItemCode}</p>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {new Date(log.mergedAt).toLocaleDateString()}
                    {log.source === "historical" && (
                      <Badge variant="outline" className="ms-2 text-[11px]">
                        Historical
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {log.source === "historical" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setHistoricalRestoreTarget(log)}
                        data-testid={`button-hist-restore-${log.mergedItemId}`}
                      >
                        <RotateCcw className="h-3 w-3 me-1" />
                        Restore
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setUnmergeTarget(log)}
                        data-testid={`button-unmerge-${log.id}`}
                      >
                        <RotateCcw className="h-3 w-3 me-1" />
                        Unmerge
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </>
  );
}
