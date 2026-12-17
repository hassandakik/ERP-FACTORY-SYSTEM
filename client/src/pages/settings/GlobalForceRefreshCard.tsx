import { useMutation } from "@tanstack/react-query";
import { RefreshCw, Shield } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type RefreshTarget = "regular" | "privileged";

const REFRESH_ENDPOINTS: Record<RefreshTarget, string> = {
  regular: "/api/admin/force-refresh-all",
  privileged: "/api/admin/force-refresh-privileged",
};

export function GlobalForceRefreshCard() {
  const { toast } = useToast();
  const mutation = useMutation({
    mutationFn: async (target: RefreshTarget) => {
      await apiRequest("POST", REFRESH_ENDPOINTS[target], {});
    },
    onSuccess: (_data, target) => {
      toast({
        title: target === "regular" ? "Regular users refresh requested" : "Admin / Owner refresh requested",
      });
      if (target === "privileged") {
        window.dispatchEvent(new Event("erp:check-build-info"));
      }
    },
    onError: (error: Error) => {
      toast({
        title: "Could not force refresh",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  return (
    <Card className="border-border/70" data-testid="card-global-force-refresh">
      <CardContent className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2">
        <Button
          className="h-10 justify-start"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate("regular")}
          data-testid="button-force-refresh-all-users"
        >
          <RefreshCw className="me-2 h-4 w-4" />
          {mutation.isPending && mutation.variables === "regular" ? "Sending…" : "Refresh Regular Users"}
        </Button>
        <Button
          className="h-10 justify-start"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate("privileged")}
          data-testid="button-force-refresh-privileged-users"
        >
          <Shield className="me-2 h-4 w-4" />
          {mutation.isPending && mutation.variables === "privileged" ? "Sending…" : "Refresh Admin / Owner Accounts"}
        </Button>
      </CardContent>
    </Card>
  );
}
