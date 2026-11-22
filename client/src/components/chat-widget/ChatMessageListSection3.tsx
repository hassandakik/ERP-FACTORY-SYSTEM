// Extracted from ./ChatMessageList.tsx
import { Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilePatchDraft, PushResult } from "./chatWidgetTypes";
import { FileDiffCard } from "./FileDiffCard";

export function ChatMessageListSection3({
  pendingFilePatches,
  setPendingFilePatches,
  setAppliedPatchFiles,
  setPerFilePushResult,
  handleApplyAllPatches,
  patchApplying,
  appliedPatchFiles,
  handleApplyPatch,
  handleGitPush,
  gitPushing,
  perFilePushResult,
}: {
  pendingFilePatches: FilePatchDraft[];
  setPendingFilePatches: (v: FilePatchDraft[]) => void;
  setAppliedPatchFiles: (v: Set<string>) => void;
  setPerFilePushResult: (v: Record<string, PushResult>) => void;
  handleApplyAllPatches: () => void;
  patchApplying: string | null;
  appliedPatchFiles: Set<string>;
  handleApplyPatch: (patch: FilePatchDraft) => void;
  handleGitPush: (filePath: string, commitMsg: string) => void;
  gitPushing: boolean;
  perFilePushResult: Record<string, PushResult>;
}) {
  return (
    <div className="mt-3 space-y-3">
      {pendingFilePatches.length > 1 && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground font-medium">{pendingFilePatches.length} files to change</span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPendingFilePatches([]);
                setAppliedPatchFiles(new Set());
                setPerFilePushResult({});
              }}
            >
              Cancel All
            </Button>
            <Button
              size="sm"
              onClick={handleApplyAllPatches}
              disabled={patchApplying !== null || pendingFilePatches.every((p) => appliedPatchFiles.has(p.filePath))}
            >
              {patchApplying !== null ? (
                <Loader2 className="h-3 w-3 animate-spin mr-1" />
              ) : (
                <Check className="h-3 w-3 mr-1" />
              )}
              Apply All
            </Button>
          </div>
        </div>
      )}
      {pendingFilePatches.map((draft) => (
        <FileDiffCard
          key={draft.filePath}
          draft={draft}
          onApply={handleApplyPatch}
          onCancel={(fp: string) =>
            setPendingFilePatches(pendingFilePatches.filter((p: FilePatchDraft) => p.filePath !== fp))
          }
          isApplying={patchApplying === draft.filePath}
          isApplied={appliedPatchFiles.has(draft.filePath)}
          onGitPush={handleGitPush}
          isPushing={gitPushing}
          pushResult={perFilePushResult[draft.filePath] ?? null}
        />
      ))}
    </div>
  );
}
