// Extracted from ./BalesHistory.tsx
import { type ReactNode } from "react";
import { Package } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";

export function BaleResults({
  isLoading,
  isEmpty,
  searchTerm,
  children,
}: {
  isLoading: boolean;
  isEmpty: boolean;
  searchTerm: string;
  children: ReactNode;
}) {
  if (isLoading) {
    return (
      <div role="status" aria-label="Loading bales">
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (isEmpty) {
    return (
      <EmptyState
        icon={Package}
        title="No bales found"
        description={searchTerm ? "Try a different search term" : undefined}
      />
    );
  }
  return children;
}
