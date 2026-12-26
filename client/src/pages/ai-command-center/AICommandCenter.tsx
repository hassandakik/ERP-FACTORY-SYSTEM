import { HiddenFileInput } from "@/components/ui/hidden-file-input";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bot, Loader2, Upload, Zap, Lightbulb } from "lucide-react";
import { useAICommandCenterState } from "./useAICommandCenterState";
import { AICommandCenterSection } from "./AICommandCenterSection";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { aiCommandCenterCatalog } from "@/i18n/catalog/ai-command-center";

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function AICommandCenter() {
  const { t } = useModuleTranslation(aiCommandCenterCatalog);
  const {
    activeTask,
    activeTaskId,
    allTasks,
    approvals,
    approveAction,
    cancelTask,
    completedSteps,
    createTask,
    fileRef,
    handleKeyDown,
    handleSubmit,
    instruction,
    plan,
    progress,
    rejectAction,
    runTask,
    setActiveTaskId,
    setInstruction,
    setTab,
    setUploadedFile,
    statusCfg,
    steps,
    tab,
    tasksQuery,
    uploadedFile,
  } = useAICommandCenterState();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 bg-background sm:px-6 sm:pt-4">
        <PageHeader
          title={t("ai-command-center.aiCommandCenter")}
          subtitle={t("ai-command-center.planTasksReviewDrafts")}
          icon={<Bot className="h-5 w-5 text-primary" />}
        />
      </div>

      {/* Body */}
      <div className="flex-1 overflow-auto">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-0 h-full divide-y lg:divide-y-0 lg:divide-x">
          {/* ── Left panel — instruction + quick tips ── */}
          <div className="lg:col-span-2 p-5 flex flex-col gap-4 bg-muted/20">
            {/* Instruction box */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Zap className="h-4 w-4 text-primary" />
                  {t("ai-command-center.newInstruction")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea
                  placeholder={t("ai-command-center.describeWhatWantAi", {
                    value:
                      typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.platform)
                        ? t("ai-command-center.return")
                        : t("ai-command-center.ctrlEnter"),
                  })}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={5}
                  data-testid="textarea-instruction"
                  className="resize-none text-sm"
                />

                {/* File upload */}
                <div
                  className="border-2 border-dashed rounded-md px-4 py-3 text-center cursor-pointer hover-elevate transition-colors"
                  {...activationProps(() => fileRef.current?.click(), { role: null })}
                  data-testid="area-file-upload"
                >
                  <Upload className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
                  {uploadedFile ? (
                    <p className="text-xs text-foreground font-medium truncate">{uploadedFile.name}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t("ai-command-center.attachExcelFile")}</p>
                  )}
                  <HiddenFileInput
                    ref={fileRef}
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => setUploadedFile(e.target.files?.[0] ?? null)}
                    aria-label={t("ai-command-center.attachExcelFile")}
                    data-testid="input-file-upload"
                  />
                </div>

                <Button
                  className="w-full gap-2"
                  onClick={handleSubmit}
                  disabled={!instruction.trim() || createTask.isPending}
                  data-testid="button-submit-instruction"
                >
                  {createTask.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> {t("ai-command-center.generatingPlan")}
                    </>
                  ) : (
                    <>
                      <Bot className="h-4 w-4" /> {t("ai-command-center.generatePlan")}
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Quick examples */}
            <ExampleInstructionsCard setInstruction={setInstruction} />
          </div>

          {/* ── Right panel — task detail + history ── */}
          <AICommandCenterSection
            activeTask={activeTask}
            activeTaskId={activeTaskId}
            allTasks={allTasks}
            approvals={approvals}
            approveAction={approveAction}
            cancelTask={cancelTask}
            completedSteps={completedSteps}
            plan={plan}
            progress={progress}
            rejectAction={rejectAction}
            runTask={runTask}
            setActiveTaskId={setActiveTaskId}
            setTab={setTab}
            statusCfg={statusCfg}
            steps={steps}
            tab={tab}
            tasksQuery={tasksQuery}
          />
        </div>
      </div>
    </div>
  );
}

function ExampleInstructionsCard({
  setInstruction,
}: {
  setInstruction: ReturnType<typeof useAICommandCenterState>["setInstruction"];
}) {
  const { t } = useModuleTranslation(aiCommandCenterCatalog);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-warning-soft-foreground" />
          {t("ai-command-center.exampleInstructions")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-1.5">
          {(
            [
              "ai-command-center.exampleLowStock",
              "ai-command-center.exampleSupplier",
              "ai-command-center.exampleItemCodes",
              "ai-command-center.exampleSalesSummary",
              "ai-command-center.examplePaymentDraft",
              "ai-command-center.examplePricing",
            ] as const
          ).map((key) => {
            const ex = t(key);
            return (
              <button
                key={key}
                className="w-full text-start text-xs text-muted-foreground py-1.5 px-2.5 rounded-md hover-elevate transition-colors leading-tight"
                onClick={() => setInstruction(ex)}
                data-testid={`button-example-${key.split(".")[1]}`}
              >
                {ex}
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
