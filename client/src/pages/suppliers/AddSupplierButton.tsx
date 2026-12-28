import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { API } from "@/lib/api/endpoints";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { MasterDataCreateDialog } from "@/pages/accountingcreate/MasterDataCreateDialog";

const PROPERTIES_CREATE_ROLES = ["Owner", "Developer", "Admin", "Create Only"];

interface AddSupplierButtonProps {
  label: string;
  /** The user's role in a Properties company, which keeps its own master data page; null in ERP. */
  propertiesRole: string | null;
  navigate: (path: string) => void;
  onCreated: () => void;
}

/** Creates a supplier from the supplier list. Hidden for roles the server does not let create one. */
export function AddSupplierButton({ label, propertiesRole, navigate, onCreated }: AddSupplierButtonProps) {
  if (propertiesRole === null) return <ErpAddSupplier label={label} onCreated={onCreated} />;
  if (!PROPERTIES_CREATE_ROLES.includes(propertiesRole)) return null;
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => navigate("/properties/master-data?entity=supplier")}
      data-testid="button-properties-add-supplier"
    >
      <Plus className="h-4 w-4 me-2" /> {label}
    </Button>
  );
}

function ErpAddSupplier({ label, onCreated }: Pick<AddSupplierButtonProps, "label" | "onCreated">) {
  const { canCreate } = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  if (!canCreate("POST", API.suppliers.list.path)) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} data-testid="button-add-supplier">
        <Plus className="h-4 w-4 me-2" /> {label}
      </Button>
      <MasterDataCreateDialog entityType="supplier" open={open} onOpenChange={setOpen} onCreated={onCreated} />
    </>
  );
}
