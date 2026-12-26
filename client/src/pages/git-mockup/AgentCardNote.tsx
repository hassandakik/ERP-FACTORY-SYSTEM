// Extracted from ./AgentCard.tsx
import { Pencil, StickyNote } from "lucide-react";
import { AgentCardNoteEditor } from "./AgentCardSection";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

export function AgentCardNote({
  editingNote,
  agentName,
  cancelNote,
  draftNote,
  saveNote,
  setDraftNote,
  note,
  setEditingNote,
}: {
  editingNote: boolean;
  agentName: string;
  cancelNote: () => void;
  draftNote: string;
  saveNote: () => void;
  setDraftNote: Dispatch<SetStateAction<string>>;
  note: string;
  setEditingNote: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="px-3 py-2 border-b bg-amber-50/60 dark:bg-amber-950/15 flex items-start gap-2 min-h-8">
      <StickyNote className="h-3.5 w-3.5 shrink-0 mt-0.5 text-warning-soft-foreground" />
      {editingNote ? (
        <AgentCardNoteEditor
          agentName={agentName}
          cancelNote={cancelNote}
          draftNote={draftNote}
          saveNote={saveNote}
          setDraftNote={setDraftNote}
        />
      ) : (
        <div className="flex-1 flex items-start justify-between gap-2">
          <p className="text-xs text-warning-soft-foreground whitespace-pre-wrap leading-relaxed">{note}</p>
          <button
            onClick={() => {
              setDraftNote(note);
              setEditingNote(true);
            }}
            title={t("git-mockup.editNote")}
            className="shrink-0 text-warning-soft-foreground hover:text-warning-soft-foreground"
            data-testid={`button-edit-note-${agentName}`}
          >
            <Pencil className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
