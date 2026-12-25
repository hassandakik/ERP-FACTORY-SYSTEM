import { saveErrorToast } from "@/lib/saveErrorToast";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

export interface CreateLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  setName: (name: string) => void;
  onCreate: (name: string) => void;
  isPending: boolean;
}

/** Owns the Create Location dialog: its open flag, the typed name and the create request. */
export function useCreateLocationDialog(): { open: () => void; dialogProps: CreateLocationDialogProps } {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const mutation = useRecordChangeMutation({
    mutationFn: async (locationName: string) => {
      const res = await apiRequest("POST", API.locations.list.path, { name: locationName });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Location created" });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      setOpen(false);
      setName("");
    },
    onError: saveErrorToast(toast, { title: "Save failed" }),
  });
  return {
    open: () => setOpen(true),
    dialogProps: {
      open,
      onOpenChange: setOpen,
      name,
      setName,
      onCreate: (locationName) => mutation.mutate(locationName),
      isPending: mutation.isPending,
    },
  };
}

export function CreateLocationDialog({
  open,
  onOpenChange,
  name,
  setName,
  onCreate,
  isPending,
}: CreateLocationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Create Location</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <Label htmlFor="create-loc-name">Location Name</Label>
          <Input
            id="create-loc-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Warehouse A"
            data-testid="input-create-location-name"
            onKeyDown={(e) => {
              if (e.key === "Enter" && name.trim()) {
                onCreate(name.trim());
              }
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => onCreate(name.trim())}
            disabled={isPending || !name.trim()}
            data-testid="button-confirm-create-location"
          >
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
