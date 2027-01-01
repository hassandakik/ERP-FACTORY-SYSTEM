import type { ICLink } from "@/pages/intercompany-links/IntercompanyLinksTypes";
import type { DataTableColumn } from "@/components/ui/data-table";
import { confirmAction } from "@/components/ConfirmHost";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import { Switch } from "@/components/ui/switch";
import { Plus, Pencil, Trash2, Users } from "lucide-react";
import { useIntercompanyLinksState } from "./useIntercompanyLinksState";
import { IntercompanyLinksDialogSection } from "./IntercompanyLinksDialogSection";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog, intercompanyText } from "@/i18n/catalog/intercompany";

const LABEL_TO_DESTINATION_COLUMNS: DataTableColumn<ICLink>[] = [
  {
    id: "label",
    get header() {
      return intercompanyText("intercompany.label");
    },
    className: "font-medium",
    cell: (link) => link.label || <span className="text-muted-foreground text-xs">—</span>,
  },
  {
    id: "sourceTriggersOn",
    get header() {
      return intercompanyText("intercompany.sourceTriggersOn");
    },
    cell: (link) => (
      <div className="text-xs">
        <p className="font-medium">{link.sourceCompanyName}</p>
        <p className="text-muted-foreground">{link.sourceLedgerName}</p>
      </div>
    ),
  },
  {
    id: "destination",
    get header() {
      return intercompanyText("intercompany.destination");
    },
    cell: (link) => (
      <div className="text-xs">
        <p className="font-medium">{link.destCompanyName}</p>
        <p className="text-muted-foreground">{link.destLedgerName}</p>
      </div>
    ),
  },
];

export default function IntercompanyLinks() {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  const {
    refetch,
    isError,
    allUsers,
    canSave,
    closeDialog,
    companies,
    createDialogMemberIds,
    deleteMutation,
    destCompanyMemberIds,
    dialogOpen,
    dstAccounts,
    editingLink,
    form,
    linkForm,
    handleSave,
    isLoading,
    isSaving,
    links,
    openCreate,
    openEdit,
    openRecipients,
    recipientForm,
    recipientsData,
    recipientsDialogLink,
    saveRecipientsMutation,
    setForm,
    setRecipientForm,
    setRecipientsDialogLink,
    srcAccounts,
    toggleActiveMutation,
  } = useIntercompanyLinksState();

  return (
    <div className="space-y-4 max-w-5xl mx-auto sm:p-6">
      {/* Header */}
      <PageHeader
        title={t("intercompany.intercompanyAccountLinks")}
        subtitle={t("intercompany.defineWhichSourceLedger")}
      >
        <Button onClick={openCreate} data-testid="button-create-link">
          <Plus className="h-4 w-4 me-1.5" />
          {t("intercompany.newLink")}
        </Button>
      </PageHeader>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingState className="m-4 py-12" />
          ) : isError && links.length === 0 ? (
            <ErrorState
              onAction={() => void refetch()}
              actionLabel={t("intercompany.tryAgain")}
              className="m-4 py-12"
            />
          ) : links.length === 0 ? (
            <EmptyState
              title={t("intercompany.noIntercompanyLinksConfigured")}
              description={t("intercompany.clickNewLinkTo")}
              className="m-4 py-12"
            />
          ) : (
            <DataTable
              columns={[
                ...LABEL_TO_DESTINATION_COLUMNS,
                {
                  id: "active",
                  header: t("intercompany.active"),
                  cell: (link) => (
                    <Switch
                      checked={link.active}
                      onCheckedChange={(checked) => toggleActiveMutation.mutate({ id: link.id, active: checked })}
                      data-testid={`switch-active-${link.id}`}
                    />
                  ),
                },
                {
                  id: "actions",
                  header: t("intercompany.actions"),
                  headerClassName: "w-32",
                  phone: "actions",
                  cell: (link) => (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openRecipients(link)}
                        title={t("intercompany.manageRecipients")}
                        data-testid={`button-recipients-${link.id}`}
                      >
                        <Users className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        aria-label={t("intercompany.edit")}
                        size="icon"
                        variant="ghost"
                        onClick={() => openEdit(link)}
                        data-testid={`button-edit-${link.id}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <DeleteLinkButton deleteMutation={deleteMutation} link={link} />
                    </div>
                  ),
                },
              ]}
              rows={links}
              rowKey={(link) => link.id}
              rowProps={(link) => ({ "data-testid": `row-link-${link.id}` })}
            />
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Dialog */}
      <IntercompanyLinksDialogSection
        allUsers={allUsers}
        canSave={canSave}
        closeDialog={closeDialog}
        companies={companies}
        createDialogMemberIds={createDialogMemberIds}
        dialogOpen={dialogOpen}
        dstAccounts={dstAccounts}
        editingLink={editingLink}
        form={form}
        linkForm={linkForm}
        handleSave={handleSave}
        isSaving={isSaving}
        setForm={setForm}
        srcAccounts={srcAccounts}
      />

      {/* Recipients Dialog */}
      <Dialog
        open={!!recipientsDialogLink}
        onOpenChange={(open) => {
          if (!open) setRecipientsDialogLink(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("intercompany.manageRecipients2")}</DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-3">
            <p className="text-xs text-muted-foreground">
              {tNode("intercompany.selectUsersInWho", {
                destCompanyName: <strong>{recipientsDialogLink?.destCompanyName}</strong>,
              })}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {allUsers
                .filter((u) => destCompanyMemberIds.includes(u.id))
                .map((u) => {
                  const selected = recipientForm.includes(u.id);
                  return (
                    <Badge
                      key={u.id}
                      variant={selected ? "default" : "outline"}
                      className="cursor-pointer select-none"
                      onClick={() => {
                        setRecipientForm(
                          selected ? recipientForm.filter((id) => id !== u.id) : [...recipientForm, u.id]
                        );
                      }}
                      data-testid={`badge-recipient-${u.id}`}
                    >
                      {u.username}
                    </Badge>
                  );
                })}
              {destCompanyMemberIds.length === 0 && (
                <p className="text-xs text-muted-foreground">{t("intercompany.noUsersFoundFor")}</p>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              {t("intercompany.current")}{" "}
              {recipientsData.map((r) => r.username || r.userId).join(", ") || t("intercompany.none")}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecipientsDialogLink(null)}>
              {t("intercompany.cancel")}
            </Button>
            <Button
              onClick={() => {
                if (!recipientsDialogLink) return;
                saveRecipientsMutation.mutate({ id: recipientsDialogLink.id, userIds: recipientForm });
              }}
              isLoading={saveRecipientsMutation.isPending && t("intercompany.saving")}
              data-testid="button-save-recipients"
            >
              {t("intercompany.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteLinkButton({
  deleteMutation,
  link,
}: {
  deleteMutation: ReturnType<typeof useIntercompanyLinksState>["deleteMutation"];
  link: ReturnType<typeof useIntercompanyLinksState>["links"][number];
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <Button
      aria-label={t("intercompany.delete")}
      size="icon"
      variant="ghost"
      onClick={voidAsync(async () => {
        if (await confirmAction({ title: t("intercompany.deleteThisLink"), tone: "destructive" }))
          deleteMutation.mutate(link.id);
      })}
      disabled={deleteMutation.isPending}
      data-testid={`button-delete-${link.id}`}
    >
      <Trash2 className="h-3.5 w-3.5 text-destructive" />
    </Button>
  );
}
