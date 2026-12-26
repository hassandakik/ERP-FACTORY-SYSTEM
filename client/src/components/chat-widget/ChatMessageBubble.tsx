// Extracted from ./ChatMessageList.tsx
import { Sparkles, ThumbsUp, ThumbsDown, Cpu } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { chatCatalog } from "@/i18n/catalog/chat";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cn } from "@/lib/utils";
import { ChatMessage } from "./chatWidgetTypes";
import { CodeBlock, PROVIDER_LABELS } from "./FileDiffCard";

export function ChatMessageBubble({
  msg,
  formatMsgTime,
  feedbackGiven,
  handleFeedback,
  lastUsedProvider,
  history,
}: {
  msg: ChatMessage;
  formatMsgTime: (iso: string) => string;
  feedbackGiven: Record<number, "positive" | "negative">;
  handleFeedback: (messageId: number, type: "positive" | "negative") => void;
  lastUsedProvider: string | null;
  history: ChatMessage[];
}) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div
      className={cn("flex gap-2.5", msg.role === "user" ? "justify-end" : "justify-start")}
      data-testid={`chat-message-${msg.id}`}
    >
      {msg.role === "assistant" && (
        <div className="shrink-0 h-7 w-7 rounded-full bg-blue-500 dark:bg-blue-600 flex items-center justify-center mt-1">
          <Sparkles className="h-3.5 w-3.5 text-white" />
        </div>
      )}
      <div className="flex flex-col max-w-[83%]">
        <MessageByline msg={msg} formatMsgTime={formatMsgTime} />
        <div
          className={cn(
            "px-4 py-2.5 text-sm leading-relaxed",
            msg.role === "user"
              ? "bg-blue-50 text-blue-900 dark:bg-blue-900/50 dark:text-blue-100 rounded-2xl rounded-se-sm"
              : "bg-muted rounded-2xl rounded-ss-sm"
          )}
        >
          {msg.role === "assistant" ? (
            <div className="prose prose-sm dark:prose-invert max-w-none wrap-break-word [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  table: ({ children }) => (
                    <div className="overflow-x-auto my-2">
                      <table className="min-w-full text-xs border-collapse">{children}</table>
                    </div>
                  ),
                  th: ({ children }) => (
                    <th className="border border-border px-2 py-1 bg-muted font-medium text-start">{children}</th>
                  ),
                  td: ({ children }) => <td className="border border-border px-2 py-1">{children}</td>,
                  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                  ul: ({ children }) => <ul className="list-disc ps-4 mb-2 space-y-1">{children}</ul>,
                  ol: ({ children }) => <ol className="list-decimal ps-4 mb-2 space-y-1">{children}</ol>,
                  li: ({ children }) => <li className="text-sm">{children}</li>,
                  code: ({ children, className }) => {
                    const isInline = !className;
                    if (isInline) {
                      return <code className="bg-muted px-1 py-0.5 rounded-sm text-xs font-mono">{children}</code>;
                    }
                    const lang = (className ?? "").replace("language-", "");
                    const codeStr = Array.isArray(children) ? children.join("") : String(children ?? "");
                    return <CodeBlock code={codeStr.replace(/\n$/, "")} lang={lang} />;
                  },
                  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
                }}
              >
                {msg.message}
              </ReactMarkdown>
            </div>
          ) : (
            <p className="whitespace-pre-wrap wrap-break-word">{msg.message}</p>
          )}
        </div>

        {msg.role === "assistant" && (
          <div className="flex items-center gap-1 mt-1 ms-1 flex-wrap">
            <Button
              aria-label={t("chat.helpful")}
              variant="ghost"
              size="icon"
              className={cn("h-6 w-6", feedbackGiven[msg.id] === "positive" && "text-success-soft-foreground")}
              onClick={() => handleFeedback(msg.id, "positive")}
              disabled={!!feedbackGiven[msg.id]}
              data-testid={`feedback-positive-${msg.id}`}
            >
              <ThumbsUp className="h-3 w-3" />
            </Button>
            <Button
              aria-label={t("chat.notHelpful")}
              variant="ghost"
              size="icon"
              className={cn("h-6 w-6", feedbackGiven[msg.id] === "negative" && "text-destructive-soft-foreground")}
              onClick={() => handleFeedback(msg.id, "negative")}
              disabled={!!feedbackGiven[msg.id]}
              data-testid={`feedback-negative-${msg.id}`}
            >
              <ThumbsDown className="h-3 w-3" />
            </Button>
            {lastUsedProvider && history[history.length - 1]?.id === msg.id && (
              <span
                className="flex items-center gap-1 text-[11px] text-muted-foreground/70 ms-1"
                data-testid={`provider-badge-${msg.id}`}
              >
                <Cpu className="h-2.5 w-2.5" />
                {PROVIDER_LABELS[lastUsedProvider] ?? lastUsedProvider}
              </span>
            )}
          </div>
        )}
      </div>
      {msg.role === "user" && (
        <div className="shrink-0 h-7 w-7 rounded-full bg-gray-200 dark:bg-zinc-700 flex items-center justify-center mt-1 text-xs font-semibold text-muted-foreground">
          U
        </div>
      )}
    </div>
  );
}

function MessageByline({ msg, formatMsgTime }: { msg: ChatMessage; formatMsgTime: (iso: string) => string }) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className={cn("flex items-center gap-1.5 mb-1 px-0.5", msg.role === "user" ? "justify-end" : "")}>
      <span className="text-[11px] text-muted-foreground">
        {msg.role === "assistant" ? t("chat.assistant") : t("chat.you")}
        {msg.createdAt ? ` · ${formatMsgTime(msg.createdAt)}` : ""}
      </span>
    </div>
  );
}
