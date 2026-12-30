import { MessageCircle } from "lucide-react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

export function SendAgentCardButton({
  agentName,
  sending,
  onSend,
}: {
  agentName: string;
  sending: boolean;
  onSend: () => Promise<void>;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={voidAsync(onSend)}
        disabled={sending}
        title={t("git-mockup.sendBalanceToWhatsapp", { agentName: String(agentName) })}
        data-testid={`button-wa-send-${agentName}`}
        className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-success-soft-border bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-emerald-900/15 transition-colors hover:bg-emerald-500 disabled:opacity-60"
      >
        {sending ? (
          <span className="animate-spin inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full" />
        ) : (
          <MessageCircle className="h-3.5 w-3.5" />
        )}
        {sending ? t("git-mockup.sending") : t("git-mockup.sendToWhatsapp")}
      </button>
    </div>
  );
}
