import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { readJson, uploadFile, type Conversation, type Detail } from "./TicketConversationApi";
import { TicketAttachmentList, TicketCaseHistory, TicketCommentList } from "./TicketConversationPanels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog } from "@/i18n/catalog/tickets";

export async function uploadInitialTicketEvidence(ticketId: number, file: File) {
  await uploadFile(ticketId, file);
}

export default function TicketConversation({
  ticketId,
  companyId,
  onBack,
  userNames,
  onChanged,
}: {
  ticketId: number;
  companyId: number | undefined;
  onBack: () => void;
  userNames: Map<string, string>;
  onChanged: () => void;
}) {
  const { t, tNode } = useModuleTranslation(ticketsCatalog);

  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [error, setError] = useState("");
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const detail = useQuery({
    queryKey: ["ticket-detail", companyId, ticketId],
    queryFn: () => readJson<Detail>(`/api/tickets/${ticketId}`),
  });
  const conversation = useQuery({
    queryKey: ["ticket-conversation", companyId, ticketId],
    queryFn: () => readJson<Conversation>(`/api/tickets/${ticketId}/conversation`),
  });
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["ticket-detail", companyId, ticketId] }),
      qc.invalidateQueries({ queryKey: ["ticket-conversation", companyId, ticketId] }),
      qc.invalidateQueries({ queryKey: ["tickets", companyId] }),
    ]);
    onChanged();
  };
  const action = useMutation({
    mutationFn: async ({ kind, note }: { kind: "seen" | "start" | "finalize" | "reopen"; note?: string }) => {
      const data = kind === "finalize" ? { resolutionNote: note } : kind === "reopen" ? { reason: note } : {};
      const response = await apiRequest("POST", `/api/tickets/${ticketId}/${kind}`, data);
      return response.json();
    },
    onSuccess: () => {
      setError("");
      setResolutionNote("");
      setReopenReason("");
      void refresh();
    },
    onError: (e: Error) => setError(e.message),
  });
  const comment = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", `/api/tickets/${ticketId}/comments`, { body: body.trim() });
      return response.json();
    },
    onSuccess: () => {
      setBody("");
      setError("");
      void refresh();
    },
    onError: (e: Error) => setError(e.message),
  });
  const upload = useMutation({
    mutationFn: (file: File) => uploadFile(ticketId, file),
    onSuccess: () => {
      setError("");
      void refresh();
    },
    onError: (e: Error) => setError(e.message),
  });
  const current = detail.data;
  // Seen receipt only when the assigned employee opens an Open ticket.
  // Deliberately keyed to the server-provided status rather than mutate identity.
  const markSeen = useEffectEvent(() => {
    if (current?.capabilities.seen && current.ticket.status === "open" && !action.isPending)
      action.mutate({ kind: "seen" });
  });
  const ticketStatus = current?.ticket.status;
  const canMarkSeen = current?.capabilities.seen;
  useEffect(() => {
    markSeen();
  }, [ticketStatus, canMarkSeen, ticketId]);
  const takeFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) upload.mutate(file);
    event.target.value = "";
  };
  const submitComment = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim()) comment.mutate();
  };
  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <Button variant="outline" onClick={onBack}>
        {t("tickets.ticketConversation.backToTickets")}
      </Button>
      {detail.isLoading && <p role="status">{t("tickets.ticketConversation.loadingTicket")}</p>}
      {detail.isError && (
        <p role="alert" className="text-destructive">
          {(detail.error as Error).message}
          <ErrorHelpButton />
        </p>
      )}
      {current && (
        <>
          <article className="rounded-xl border bg-card p-4 sm:p-6">
            <p className="text-sm text-muted-foreground">{current.ticket.ticketNumber}</p>
            <h2 className="mt-1 text-xl font-semibold">{current.ticket.title}</h2>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{current.ticket.description}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <span className="rounded bg-muted px-2 py-1">
                {tNode("tickets.ticketConversation.status", { status: current.ticket.status })}
              </span>
              <span className="rounded bg-muted px-2 py-1">
                {tNode("tickets.ticketConversation.priority", { priority: current.ticket.priority })}
              </span>
              <span className="rounded bg-muted px-2 py-1">
                {tNode("tickets.ticketConversation.assigned", {
                  userNames: userNames.get(current.ticket.assignedTo) ?? "Employee",
                })}
              </span>
            </div>
            {current.records.map((record) => (
              <p key={record.id} className="mt-2 text-sm">
                {tNode("tickets.ticketConversation.linked", {
                  recordType: record.recordType,
                  displayReference: record.displayReference,
                })}
              </p>
            ))}
          </article>
          <div className="rounded-xl border bg-card p-4 sm:p-6">
            <h3 className="font-semibold">{t("tickets.ticketConversation.progressAndCorrection")}</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {current.capabilities.start && (
                <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate({ kind: "start" })}>
                  {t("tickets.ticketConversation.startWorking")}
                </Button>
              )}
            </div>
            {current.capabilities.finalize && (
              <form
                className="mt-4 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  action.mutate({ kind: "finalize", note: resolutionNote });
                }}
              >
                <label className="block text-sm font-medium" htmlFor="ticket-resolution">
                  {t("tickets.ticketConversation.correctionResolutionExplanation")}
                </label>
                <Textarea
                  id="ticket-resolution"
                  required
                  maxLength={10000}
                  minLength={1}
                  rows={3}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder={t("tickets.ticketConversation.explainExactlyWhatWasCorrectedAttach")}
                />
                <Button disabled={action.isPending || !resolutionNote.trim()} type="submit">
                  {t("tickets.ticketConversation.finalizeTicket")}
                </Button>
              </form>
            )}
            {current.capabilities.reopen && (
              <form
                className="mt-4 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  action.mutate({ kind: "reopen", note: reopenReason });
                }}
              >
                <label className="block text-sm font-medium" htmlFor="ticket-reopen">
                  {t("tickets.ticketConversation.reasonToReopen")}
                </label>
                <Textarea
                  id="ticket-reopen"
                  required
                  maxLength={10000}
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  rows={2}
                />
                <Button disabled={action.isPending || !reopenReason.trim()} variant="outline" type="submit">
                  {t("tickets.ticketConversation.reopenTicket")}
                </Button>
              </form>
            )}
            {current.ticket.status === "finalized" && (
              <p className="mt-2 text-sm text-muted-foreground">
                {t("tickets.ticketConversation.finalizedTheCreatorOrAnAuthorized")}
              </p>
            )}
          </div>
          <div className="rounded-xl border bg-card p-4 sm:p-6">
            <h3 className="font-semibold">{t("tickets.ticketConversation.photosAndEvidence")}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("tickets.ticketConversation.privateAttachmentsJpegPngWebpOr")}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label={t("tickets.ticketConversation.captureTicketPhoto")}
                onChange={takeFile}
              />
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                aria-label={t("tickets.ticketConversation.uploadTicketEvidence")}
                onChange={takeFile}
              />
              <Button
                type="button"
                variant="outline"
                disabled={upload.isPending}
                onClick={() => cameraInput.current?.click()}
              >
                {t("tickets.ticketConversation.takePhoto")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={upload.isPending}
                onClick={() => fileInput.current?.click()}
              >
                {t("tickets.ticketConversation.uploadFile")}
              </Button>
            </div>
            {upload.isPending && (
              <p role="status" className="mt-2 text-sm">
                {t("tickets.ticketConversation.uploadingEvidence")}
              </p>
            )}
            {conversation.isLoading && (
              <p role="status" className="mt-2 text-sm">
                {t("tickets.ticketConversation.loadingEvidence")}
              </p>
            )}
            <TicketAttachmentList
              ticketId={ticketId}
              attachments={conversation.data?.attachments}
              userNames={userNames}
            />
          </div>
          <TicketCaseHistory events={conversation.data?.events} userNames={userNames} />
          <div className="rounded-xl border bg-card p-4 sm:p-6">
            <h3 className="font-semibold">{t("tickets.ticketConversation.caseConversation")}</h3>
            <TicketCommentList comments={conversation.data?.comments} userNames={userNames} />
            <form onSubmit={submitComment} className="mt-4 space-y-2">
              <label htmlFor="ticket-comment" className="block text-sm font-medium">
                {t("tickets.ticketConversation.addACommentOrCorrectionUpdate")}
              </label>
              <Textarea
                id="ticket-comment"
                rows={3}
                maxLength={10000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={t("tickets.ticketConversation.whatHaveYouCheckedOrCorrected")}
              />
              <Button disabled={comment.isPending || !body.trim()} type="submit">
                {t("tickets.ticketConversation.postComment")}
              </Button>
            </form>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
    </section>
  );
}
