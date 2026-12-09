// Extracted from ./useFactoryProformasModel.ts
import { useFactoryProformasDataModel } from "./useFactoryProformasDataModel";
import { useFactoryProformasMutations } from "./useFactoryProformasMutations";

export function useFactoryProformasFormHandlers({
  addLineMutation,
  addLineProformaId,
  createProformaMutation,
  customerId,
  editLineMutation,
  editLineValues,
  editingLine,
  newLine,
}: Pick<
  Awaited<ReturnType<typeof useFactoryProformasDataModel>> & Awaited<ReturnType<typeof useFactoryProformasMutations>>,
  | "addLineMutation"
  | "addLineProformaId"
  | "createProformaMutation"
  | "customerId"
  | "editLineMutation"
  | "editLineValues"
  | "editingLine"
  | "newLine"
>) {
  /** Called by CreateProformaDialog with its validated values; resolves when saved. */
  const handleCreateProforma = async (values: { name: string; destination: string }) => {
    if (!values.name.trim() || !values.destination.trim() || !customerId) return;
    await createProformaMutation.mutateAsync({
      customerId,
      name: values.name.trim(),
      destination: values.destination.trim(),
      isActive: false,
    });
  };

  const handleAddLine = () => {
    if (
      !addLineProformaId ||
      !newLine.articleCode.trim() ||
      !newLine.productName.trim() ||
      !newLine.quantity ||
      !newLine.pricePerBale
    )
      return;
    addLineMutation.mutate({
      proformaId: addLineProformaId,
      articleCode: newLine.articleCode.trim(),
      productName: newLine.productName.trim(),
      quantity: parseInt(newLine.quantity),
      pricePerBale: newLine.pricePerBale,
    });
  };

  const handleEditLine = () => {
    if (!editingLine || !editLineValues.pricePerBale || !editLineValues.quantity) return;
    editLineMutation.mutate({
      id: editingLine.id,
      pricePerBale: editLineValues.pricePerBale,
      productName: editLineValues.productName,
      quantity: editLineValues.quantity,
      weightPerBaleKg: editLineValues.weightPerBaleKg,
    });
  };
  return { handleAddLine, handleCreateProforma, handleEditLine };
}
