/** What the Containers OTW page shows while its list is not there yet. */
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";

export function ContainersLoadError(props: { embedded?: boolean; error: unknown; refetch: () => void }) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      {!props.embedded && <PageHeader title="Containers OTW" subtitle="Active container logistics and tracking" />}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center space-y-2">
          <AlertTriangle className="h-8 w-8 text-destructive-soft-foreground mx-auto" />
          <p className="text-sm font-medium">Failed to load containers</p>
          <p className="text-xs text-muted-foreground">
            {props.error instanceof Error ? props.error.message : "Unknown error"}
          </p>
          <Button variant="outline" size="sm" onClick={props.refetch} data-testid="button-containers-retry">
            Try again
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ContainersLoading({ embedded }: { embedded?: boolean }) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      {!embedded && <PageHeader title="Containers OTW" subtitle="Active container logistics and tracking" />}
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-muted-foreground">Loading containers…</p>
      </div>
    </div>
  );
}
