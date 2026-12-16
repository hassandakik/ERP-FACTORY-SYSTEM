import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { uploadContainerDocument } from "@/lib/api/uploadContainerDocument";
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

export function useUploadDocMutation({
  recordChanges,
  containerId,
  setShowUploadDialog,
  setUploadDocTypeId,
  setUploadFile,
  toast,
}: {
  recordChanges: import("@/hooks/useExistingRecordChangeAccess").ExistingRecordChangeAccess;
  containerId: string | undefined;
  setShowUploadDialog: React.Dispatch<React.SetStateAction<boolean>>;
  setUploadDocTypeId: React.Dispatch<React.SetStateAction<string>>;
  setUploadFile: React.Dispatch<React.SetStateAction<File | null>>;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  return useMutation({
    mutationFn: async ({ docTypeId, file }: { docTypeId: number; file: File }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return uploadContainerDocument(containerId, docTypeId, file);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.containers.path, containerId, "documents"] });
      void queryClient.invalidateQueries({ queryKey: [erpEndpoints.container(containerId)] });
      setShowUploadDialog(false);
      setUploadDocTypeId("");
      setUploadFile(null);
      toast({ title: "Document uploaded" });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Upload failed", description: e.message, variant: "destructive" }),
  });
}
