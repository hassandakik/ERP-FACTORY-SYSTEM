/** Answer the AI worker, or tell it what to do next, on a job that has stopped. */
import { useState } from "react";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { aiCommandCenterCatalog } from "@/i18n/catalog/ai-command-center";

export function CarryOnBox({
  pending,
  onSend,
  onNewTask,
}: {
  pending: boolean;
  onSend: (message: string) => void;
  onNewTask: () => void;
}) {
  const { t } = useModuleTranslation(aiCommandCenterCatalog);
  const [message, setMessage] = useState("");
  const send = () => {
    onSend(message.trim());
    setMessage("");
  };
  return (
    <div className="space-y-2">
      <Textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder={t("ai-command-center.replyPlaceholder")}
        aria-label={t("ai-command-center.replyPlaceholder")}
        rows={2}
        className="resize-none text-sm"
        data-testid="textarea-reply"
      />
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={onNewTask} data-testid="button-clear-task" className="gap-1.5">
          <RotateCcw className="h-3.5 w-3.5" />
          {t("ai-command-center.newTask")}
        </Button>
        <Button
          size="sm"
          onClick={send}
          disabled={!message.trim() || pending}
          data-testid="button-send-reply"
          className="gap-1.5"
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          {t("ai-command-center.send")}
        </Button>
      </div>
    </div>
  );
}
