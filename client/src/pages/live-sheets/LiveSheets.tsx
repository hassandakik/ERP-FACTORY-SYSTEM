import { useSaveAction } from "@/hooks/use-save-action";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { z } from "zod";
import { Plus, Sheet } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import type { AuthMe } from "@shared/apiTypes";
import { LiveSheetsSheetList, type LiveSpreadsheet } from "./LiveSheetsSheetList";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { liveSheetsText, liveSheetsCatalog } from "@/i18n/catalog/live-sheets";

const formSchema = z.object({
  name: z.string().min(1, { error: () => liveSheetsText("live-sheets.nameIsRequired") }),
  url: z.string().url("Must be a valid URL (e.g. https://docs.google.com/...)"),
  description: z.string().optional(),
  isActive: z.boolean().default(true),
});

type FormValues = z.infer<typeof formSchema>;

function SheetFormDialog({
  open,
  onClose,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  existing?: LiveSpreadsheet | null;
  isAdmin: boolean;
}) {
  const { t } = useModuleTranslation(liveSheetsCatalog);
  const isEdit = !!existing;

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: existing?.name ?? "",
      url: existing?.url ?? "",
      description: existing?.description ?? "",
      isActive: existing?.isActive ?? true,
    },
  });

  const mutation = useSaveAction({
    mutationFn: async (values: FormValues) => {
      if (existing) {
        return apiRequest("PATCH", `/api/live-spreadsheets/${existing.id}`, values);
      }
      return apiRequest("POST", "/api/live-spreadsheets", values);
    },
    invalidate: [["/api/live-spreadsheets"]],
    success: {
      title: isEdit ? t("live-sheets.updated") : t("live-sheets.added"),
      description: isEdit ? t("live-sheets.sheetLinkUpdated") : t("live-sheets.sheetLinkAdded"),
    },
    onSaved: () => onClose(),
    errorTitle: t("live-sheets.saveFailed"),
  });

  const onSubmit = (values: FormValues) => mutation.mutate(values);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? t("live-sheets.editSheetLink") : t("live-sheets.addSheetLink")}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-4" noValidate>
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("live-sheets.name")}</FormLabel>
                  <FormControl>
                    <Input placeholder={t("live-sheets.eGWeeklySales")} {...field} data-testid="input-sheet-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="url"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("live-sheets.googleSheetUrl")}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="https://docs.google.com/spreadsheets/..."
                      {...field}
                      data-testid="input-sheet-url"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {t("live-sheets.description")}{" "}
                    <span className="text-muted-foreground text-xs">{t("live-sheets.optional")}</span>
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("live-sheets.whatIsThisSheet")}
                      rows={2}
                      {...field}
                      data-testid="input-sheet-description"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {isEdit && (
              <FormField
                control={form.control}
                name="isActive"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-3">
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        data-testid="switch-sheet-active"
                      />
                    </FormControl>
                    <Label>{t("live-sheets.activeVisibleToAll")}</Label>
                  </FormItem>
                )}
              />
            )}
            <SheetFormActions onClose={onClose} isSaving={mutation.isPending} />
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function SheetFormActions({ onClose, isSaving }: { onClose: () => void; isSaving: boolean }) {
  const { t } = useModuleTranslation(liveSheetsCatalog);
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        {t("live-sheets.cancel")}
      </Button>
      <Button type="submit" disabled={isSaving} data-testid="button-save-sheet">
        {isSaving ? t("live-sheets.saving") : t("live-sheets.save")}
      </Button>
    </DialogFooter>
  );
}

export default function LiveSheets() {
  const { t, tNode } = useModuleTranslation(liveSheetsCatalog);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<LiveSpreadsheet | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LiveSpreadsheet | null>(null);

  const { data: me } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const isAdmin = hasRolePermission(me?.role, "company.privileged");

  const {
    data: sheets = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<LiveSpreadsheet[]>({
    queryKey: ["/api/live-spreadsheets"],
  });

  const deleteMutation = useSaveAction({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/live-spreadsheets/${id}`),
    invalidate: [["/api/live-spreadsheets"]],
    success: { title: t("live-sheets.deleted"), description: t("live-sheets.sheetLinkRemoved") },
    onSaved: () => setDeleteTarget(null),
    errorTitle: t("live-sheets.deleteFailed"),
  });

  const openAdd = () => {
    setEditTarget(null);
    setDialogOpen(true);
  };
  const openEdit = (s: LiveSpreadsheet) => {
    setEditTarget(s);
    setDialogOpen(true);
  };
  const closeDialog = () => {
    setDialogOpen(false);
    setEditTarget(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("live-sheets.liveSheets")} subtitle={t("live-sheets.sharedGoogleSheetsClick")}>
        {isAdmin && (
          <Button onClick={openAdd} data-testid="button-add-sheet">
            <Plus className="w-4 h-4 me-2" />
            {t("live-sheets.addSheet")}
          </Button>
        )}
      </PageHeader>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : isError && sheets.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("live-sheets.tryAgain")} className="py-12" />
      ) : sheets.length === 0 ? (
        <EmptyState
          icon={Sheet}
          title={t("live-sheets.noLiveSheetsYet")}
          description={isAdmin ? t("live-sheets.clickAddSheetTo") : undefined}
          className="py-12"
        />
      ) : (
        <LiveSheetsSheetList sheets={sheets} isAdmin={isAdmin} openEdit={openEdit} setDeleteTarget={setDeleteTarget} />
      )}

      <SheetFormDialog open={dialogOpen} onClose={closeDialog} existing={editTarget} isAdmin={isAdmin} />

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("live-sheets.removeSheetLink")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tNode("live-sheets.thisWillRemoveFrom", { name: <strong>{deleteTarget?.name}</strong> })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("live-sheets.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-delete-sheet"
            >
              {deleteMutation.isPending ? t("live-sheets.removing") : t("live-sheets.remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
