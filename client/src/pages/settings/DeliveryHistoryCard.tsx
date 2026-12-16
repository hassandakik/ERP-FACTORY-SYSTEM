// Extracted from ./ScheduledWhatsAppMessagesTab.tsx
import { EmptyState } from "@/components/ui/page-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2 } from "lucide-react";
import { useScheduledWhatsAppMessagesTabState } from "./useScheduledWhatsAppMessagesTabState";

export function DeliveryHistoryCard({
  history,
}: Pick<ReturnType<typeof useScheduledWhatsAppMessagesTabState>, "history">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex gap-2 items-center">
          <CheckCircle2 className="w-5 h-5" /> Send history
        </CardTitle>
        <CardDescription>Latest 100 delivery attempts. A separate result is recorded for each group.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {!history.length && <EmptyState title="No messages have been sent yet." />}
        {history.map((entry) => (
          <div key={entry.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
            <div>
              <p className="font-medium">
                {entry.title} → {entry.recipientName}
              </p>
              <p className="text-xs text-muted-foreground">{entry.localDate}</p>
              {entry.error && <p className="text-xs text-destructive break-words">{entry.error}</p>}
            </div>
            <Badge variant={entry.status === "failed" ? "destructive" : "outline"}>{entry.status}</Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
