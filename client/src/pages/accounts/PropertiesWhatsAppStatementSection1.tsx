// Extracted from ./PropertiesWhatsAppStatement.tsx
import { Label } from "@/components/ui/label";
import type { usePropertiesWhatsAppStatementPart1 } from "./usePropertiesWhatsAppStatementPart1";

export function PropertiesWhatsAppStatementSection1({
  history,
}: {
  history: ReturnType<typeof usePropertiesWhatsAppStatementPart1>["history"];
}) {
  return (
    <div className="space-y-2">
      <Label>Recent deliveries</Label>
      <div className="max-h-32 overflow-y-auto rounded-md border text-xs">
        {history.length === 0 && <p className="p-3 text-muted-foreground">No statement sends yet.</p>}
        {history.slice(0, 8).map((item, index) => (
          <div key={index} className="flex items-center justify-between gap-3 border-b last:border-0 px-3 py-2">
            <span>
              {item.mode === "scheduled" ? "Auto" : "Manual"} · {new Date(item.created_at).toLocaleString()}
            </span>
            <span title={item.error || ""} className={item.status === "accepted" ? "text-green-600" : "text-amber-600"}>
              {item.status === "accepted" ? "Accepted by WhatsApp" : item.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
