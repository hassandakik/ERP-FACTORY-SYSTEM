import { Badge } from "@/components/ui/badge";

/** Green once an advance or deduction is settled, amber while it is still open. */
export function SettledBadge({ settled, done, open }: { settled: boolean; done: string; open: string }) {
  if (settled) return <Badge variant="success">{done}</Badge>;
  return (
    <Badge variant="outline" className="border-warning text-warning-soft-foreground">
      {open}
    </Badge>
  );
}
