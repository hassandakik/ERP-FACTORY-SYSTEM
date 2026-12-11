import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder shown while the payroll run view loads its workers and runs. */
export function ERPRunPayrollViewLoading() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-full" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-36 rounded-md" />
        ))}
      </div>
    </div>
  );
}
