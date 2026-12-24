import { ConfirmDialog } from "@/components/ConfirmDialog";

interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  title?: string;
  description?: string;
}

/** ConfirmDialog with the app's standard wording for a permanent delete. */
export function DeleteConfirmDialog({
  title = "ARE YOU SURE YOU WANT TO DELETE THIS?",
  description = "This action cannot be undone.",
  ...dialog
}: DeleteConfirmDialogProps) {
  return <ConfirmDialog {...dialog} title={title} description={description} confirmText="Delete" tone="destructive" />;
}
