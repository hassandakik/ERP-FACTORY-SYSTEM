// Extracted from ./ChatMessageList.tsx
import { Bot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export function ChatEmptyState({
  displaySuggestions,
  handleSuggestionClick,
}: {
  displaySuggestions: string[];
  handleSuggestionClick: (suggestion: string) => void;
}) {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="flex flex-col items-center justify-center h-full text-center py-6">
      <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
        <Bot className="h-8 w-8 text-primary" />
      </div>
      <h3 className="font-semibold text-lg mb-1">{t("chat.helloImAiAssistant")}</h3>
      <p className="text-sm text-muted-foreground mb-4 max-w-[280px]">{t("chat.askMeAnythingErp")}</p>

      {displaySuggestions.length > 0 && (
        <div className="w-full space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{t("chat.tryAsking")}</p>
          <div className="flex flex-wrap gap-2 justify-center">
            {displaySuggestions.map((suggestion, index) => (
              <Badge
                key={index}
                variant="outline"
                className="cursor-pointer hover-elevate text-xs py-1.5 px-3"
                onClick={() => handleSuggestionClick(suggestion)}
                data-testid={`suggestion-chip-${index}`}
              >
                {suggestion}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
