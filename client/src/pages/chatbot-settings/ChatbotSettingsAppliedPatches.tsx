// Extracted from ./ChatbotSettingsTabsContentSection.tsx
import { formatDatePattern } from "@/lib/format/dates";
import { DataTable } from "@/components/ui/data-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TabsContent } from "@/components/ui/tabs";
import { Check, FileCode, GitCommit, History, Loader2, RotateCcw } from "lucide-react";

import { useChatbotSettingsState } from "./useChatbotSettingsState";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatbotSettingsCatalog } from "@/i18n/catalog/chatbot-settings";

export function ChatbotSettingsAppliedPatches({
  patchHistory,
  patchHistoryError,
  patchHistoryLoading,
  refetchPatchHistory,
  revertMutation,
}: Pick<
  ReturnType<typeof useChatbotSettingsState>,
  "patchHistory" | "patchHistoryError" | "patchHistoryLoading" | "refetchPatchHistory" | "revertMutation"
>) {
  const { t } = useModuleTranslation(chatbotSettingsCatalog);
  return (
    <TabsContent value="patches" className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            {t("chatbot-settings.appliedCodePatches")}
          </CardTitle>
          <CardDescription>{t("chatbot-settings.everyFileChange")}</CardDescription>
        </CardHeader>
        <CardContent>
          {patchHistoryLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : patchHistoryError && patchHistory.length === 0 ? (
            <ErrorState
              onAction={() => void refetchPatchHistory()}
              actionLabel={t("chatbot-settings.tryAgain")}
              className="py-12"
            />
          ) : patchHistory.length === 0 ? (
            <EmptyState
              icon={FileCode}
              title={t("chatbot-settings.noPatchesAppliedYet")}
              description={t("chatbot-settings.appliedAiCodeChanges")}
              className="py-12"
            />
          ) : (
            <div className="table-responsive">
              <AppliedPatchesTable patchHistory={patchHistory} revertMutation={revertMutation} />
            </div>
          )}
        </CardContent>
      </Card>
    </TabsContent>
  );
}

function AppliedPatchesTable({
  patchHistory,
  revertMutation,
}: Pick<ReturnType<typeof useChatbotSettingsState>, "patchHistory" | "revertMutation">) {
  const { t } = useModuleTranslation(chatbotSettingsCatalog);
  return (
    <DataTable
      rows={patchHistory}
      rowKey={(entry) => entry.id}
      rowProps={(entry) => ({ "data-testid": `row-patch-${entry.id}` })}
      columns={[
        {
          id: "file",
          header: t("chatbot-settings.file"),
          className: "font-mono text-xs max-w-[180px] truncate",
          cell: (entry) => (
            <>
              <div className="flex items-center gap-1.5">
                <FileCode className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="truncate">{entry.filePath.replace(/^.*\//, "")}</span>
              </div>
              <span className="text-[11px] text-muted-foreground block truncate">{entry.filePath}</span>
            </>
          ),
          cellProps: (entry) => ({ title: entry.filePath }),
        },
        {
          id: "description",
          header: t("chatbot-settings.description"),
          className: "text-xs max-w-[200px]",
          cell: (entry) => <span className="text-muted-foreground truncate block">{entry.description || "—"}</span>,
        },
        {
          id: "applied",
          header: t("chatbot-settings.applied"),
          className: "text-xs text-muted-foreground whitespace-nowrap",
          cell: (entry) => formatDatePattern(new Date(entry.appliedAt), "MMM d, h:mm a"),
        },
        {
          id: "commit",
          header: t("chatbot-settings.commit"),
          className: "text-xs",
          cell: (entry) =>
            entry.commitHash ? (
              <div className="flex items-center gap-1 text-muted-foreground">
                <GitCommit className="h-3 w-3 shrink-0" />
                <span className="font-mono">{entry.commitHash.slice(0, 7)}</span>
              </div>
            ) : (
              <span className="text-muted-foreground/50">—</span>
            ),
        },
        {
          id: "status",
          header: t("chatbot-settings.status"),
          cell: (entry) =>
            entry.revertedAt ? (
              <Badge variant="secondary" className="text-xs">
                <RotateCcw className="h-3 w-3 me-1" />
                {t("chatbot-settings.reverted")}
              </Badge>
            ) : (
              <Badge variant="success" className="text-xs">
                <Check className="h-3 w-3 me-1" />
                {t("chatbot-settings.applied")}
              </Badge>
            ),
        },
        {
          id: "action",
          header: t("chatbot-settings.action"),
          align: "end",
          cell: (entry) =>
            !entry.revertedAt && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => revertMutation.mutate(entry.id)}
                disabled={revertMutation.isPending}
                data-testid={`button-revert-${entry.id}`}
              >
                {revertMutation.isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin me-1" />
                ) : (
                  <RotateCcw className="h-3 w-3 me-1" />
                )}
                {t("chatbot-settings.revert")}
              </Button>
            ),
          phone: "actions",
        },
      ]}
    />
  );
}
