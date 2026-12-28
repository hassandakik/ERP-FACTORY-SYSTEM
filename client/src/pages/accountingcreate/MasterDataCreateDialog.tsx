import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { EntityFormWrapper } from "./components/EntityFormWrapper";
import type { CreatedMasterRecord, EntityType } from "./types";
import { entityConfig } from "./utils";

interface MasterDataCreateDialogProps {
  entityType: EntityType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the server stored the record; not called when the save was queued offline. */
  onCreated?: (record: CreatedMasterRecord) => void;
}

/** Creates one master record from the page that owns it: a supplier, ledger account or stock group. */
export function MasterDataCreateDialog({ entityType, open, onOpenChange, onCreated }: MasterDataCreateDialogProps) {
  const config = entityConfig[entityType];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] max-w-3xl overflow-y-auto p-0"
        aria-describedby={undefined}
        data-testid={`dialog-create-${entityType}`}
      >
        <DialogTitle className="sr-only">{config.label}</DialogTitle>
        {/* React bubbles submit through portals: without this, saving would also submit a form that opened the dialog. */}
        <div onSubmit={(event) => event.stopPropagation()}>
          <EntityFormWrapper
            entityType={entityType}
            config={config}
            onSaved={(record) => {
              if (record) onCreated?.(record);
              onOpenChange(false);
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
