// Extracted from ./AgentCard.tsx
import { Pencil, StickyNote } from "lucide-react";
import { AgentCardSection3 } from "./AgentCardSection";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function AgentCardSection1({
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
  return (
    <div className="px-3 py-2 border-b bg-amber-50/60 dark:bg-amber-950/15 flex items-start gap-2 min-h-8">
      <StickyNote className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
      {editingNote ? (
        <AgentCardSection3
          agentName={agentName}
          cancelNote={cancelNote}
          draftNote={draftNote}
          saveNote={saveNote}
          setDraftNote={setDraftNote}
        />
      ) : (
        <div className="flex-1 flex items-start justify-between gap-2">
          <p className="text-xs text-amber-800 dark:text-amber-300 whitespace-pre-wrap leading-relaxed">{note}</p>
          <button
            onClick={() => {
              setDraftNote(note);
              setEditingNote(true);
            }}
            title="Edit note"
            className="shrink-0 text-amber-500 hover:text-amber-700 dark:hover:text-amber-300"
            data-testid={`button-edit-note-${agentName}`}
          >
            <Pencil className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
