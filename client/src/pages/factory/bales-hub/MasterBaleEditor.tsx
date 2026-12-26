import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState, type FormEvent, type Dispatch, type SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { invalidateRefSacReports } from "./invalidateRefSacReports";
import {
  masterBaleCreateBody,
  masterBaleEditBody,
  type MasterBaleOptions,
  type MasterBaleRow,
} from "@shared/factoryMasterBaleContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";
const initialForm = () => ({
  productId: "",
  locationId: "",
  originalWeightKg: "",
  businessDate: getAppDate(),
  notes: "",
});

export function useMasterBaleEditor(
  companyId: number,
  endpoint: string,
  canManage: boolean,
  setPage: (page: number) => void
) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState<MasterBaleRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState("");
  const mutation = useRecordChangeMutation({
    mutationFn: async () => {
      const metadata = { expectedCompanyId: companyId, businessDate: form.businessDate, notes: form.notes };
      if (editing) {
        const body = masterBaleEditBody.parse(metadata);
        return (await apiRequest("PATCH", endpoint + "/" + editing.id, body)).json() as Promise<{
          referenceNumber: string;
        }>;
      }
      const body = masterBaleCreateBody.parse({
        ...metadata,
        productId: Number(form.productId),
        locationId: Number(form.locationId),
        originalWeightKg: form.originalWeightKg,
      });
      return (await apiRequest("POST", endpoint, body)).json() as Promise<{ referenceNumber: string }>;
    },
    onSuccess: async (result) => {
      setMessage(
        editing
          ? factoryStockText("factory-stock.updated", { reference: result.referenceNumber })
          : factoryStockText("factory-stock.created", { reference: result.referenceNumber })
      );
      setForm(initialForm());
      setEditing(null);
      setFormOpen(false);
      setPage(1);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: companyQueryKey(endpoint, companyId) }),
        invalidateRefSacReports(),
      ]);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : t("factory-stock.masterBaleCouldNot")),
  });
  const change = (field: keyof typeof form, value: string) => setForm((old) => ({ ...old, [field]: value }));
  const startCreate = createStartCreate({ setEditing, setForm, setMessage, setFormOpen });
  const startEdit = (row: MasterBaleRow) => {
    setEditing(row);
    setForm({
      productId: String(row.productId),
      locationId: String(row.locationId),
      originalWeightKg: row.originalWeightKg,
      businessDate: row.businessDate,
      notes: row.notes ?? "",
    });
    setMessage("");
    setFormOpen(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canManage && !mutation.isPending) mutation.mutate();
  };

  return {
    startCreate,
    startEdit,
    message,
    pending: mutation.isPending,
    failed: mutation.isError,
    fields: { formOpen, form, editing, change, submit, setFormOpen, setEditing, pending: mutation.isPending },
  };
}
export function MasterBaleEditor({
  fields,
  options,
}: {
  fields: ReturnType<typeof useMasterBaleEditor>["fields"];
  options?: MasterBaleOptions;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { formOpen, form, editing, change, submit, setFormOpen, setEditing, pending } = fields;
  if (!formOpen) return null;
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border bg-card p-4">
      <h3 className="font-semibold">
        {editing
          ? t("factory-stock.edit", { referenceNumber: String(editing.referenceNumber) })
          : t("factory-stock.addMasterBale")}
      </h3>
      {renderBaleFields(fields, options)}
      <div className="space-y-1">
        <Label htmlFor="master-bale-notes">{t("factory-stock.notesOptional")}</Label>
        <Input
          id="master-bale-notes"
          maxLength={1000}
          value={form.notes}
          onChange={(e) => change("notes", e.target.value)}
        />
      </div>
      {editing && <p className="text-xs text-muted-foreground">{t("factory-stock.productLocationAndOriginal")}</p>}
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11" type="submit" disabled={pending}>
          {pending ? t("factory-stock.saving") : editing ? t("factory-stock.update") : t("factory-stock.save")}
        </Button>
        <Button
          className="min-h-11"
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        >
          {t("factory-stock.cancel")}
        </Button>
      </div>
    </form>
  );
}

function renderBaleFields(fields: ReturnType<typeof useMasterBaleEditor>["fields"], options?: MasterBaleOptions) {
  const { form, editing, change } = fields;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-1">
        <Label htmlFor="master-bale-product">
          <FactoryStockMessage k="factory-stock.product" />
        </Label>
        {editing ? (
          <Input id="master-bale-product" readOnly value={editing.productName} />
        ) : (
          <Select required value={form.productId} onValueChange={(value) => change("productId", value)}>
            <SelectTrigger id="master-bale-product" className="min-h-11 w-full text-base">
              <SelectValue placeholder={factoryStockText("factory-stock.selectProduct")} />
            </SelectTrigger>
            <SelectContent>
              {options?.products.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.code} — {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="space-y-1">
        <Label htmlFor="master-bale-location">
          <FactoryStockMessage k="factory-stock.location" />
        </Label>
        {editing ? (
          <Input id="master-bale-location" readOnly value={editing.locationName} />
        ) : (
          <Select required value={form.locationId} onValueChange={(value) => change("locationId", value)}>
            <SelectTrigger id="master-bale-location" className="min-h-11 w-full text-base">
              <SelectValue placeholder={factoryStockText("factory-stock.selectLocation")} />
            </SelectTrigger>
            <SelectContent>
              {options?.locations.map((l) => (
                <SelectItem key={l.id} value={String(l.id)}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="space-y-1">
        <Label htmlFor="master-bale-weight">
          <FactoryStockMessage k="factory-stock.weightKg" />
        </Label>
        <Input
          id="master-bale-weight"
          className="h-11 text-base"
          required
          inputMode="decimal"
          readOnly={!!editing}
          value={form.originalWeightKg}
          onChange={(e) => change("originalWeightKg", e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="master-bale-date">
          <FactoryStockMessage k="factory-stock.date" />
        </Label>
        <InputSection form={form} change={change} />
      </div>
    </div>
  );
}

function InputSection({
  form,
  change,
}: {
  form: { productId: string; locationId: string; originalWeightKg: string; businessDate: string; notes: string };
  change: (field: "notes" | "productId" | "locationId" | "businessDate" | "originalWeightKg", value: string) => void;
}) {
  return (
    <Input
      id="master-bale-date"
      className="h-11 text-base"
      required
      type="date"
      value={form.businessDate}
      onChange={(e) => change("businessDate", e.target.value)}
    />
  );
}

function createStartCreate({
  setEditing,
  setForm,
  setMessage,
  setFormOpen,
}: {
  setEditing: Dispatch<SetStateAction<MasterBaleRow | null>>;
  setForm: Dispatch<
    SetStateAction<{
      productId: string;
      locationId: string;
      originalWeightKg: string;
      businessDate: string;
      notes: string;
    }>
  >;
  setMessage: Dispatch<SetStateAction<string>>;
  setFormOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return () => {
    setEditing(null);
    setForm(initialForm());
    setMessage("");
    setFormOpen(true);
  };
}
