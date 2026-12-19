import type { useBaleProductsModel } from "../useBaleProductsModel";
import type { ProductEditPayload } from "./ProductEditPayload";
type Model = ReturnType<typeof useBaleProductsModel>;
export function changedProductFields(
  editForm: Model["editForm"],
  editingProduct: NonNullable<Model["editingProduct"]>,
  hasAutomaticLabel: boolean,
) {
  const payload: ProductEditPayload = {};
  const name = editForm.name.trim();
  if (name !== editingProduct.name) payload.name = name;

  const articleCode = editForm.articleCode.trim();
  if (articleCode !== (editingProduct.articleCode ?? "")) payload.articleCode = articleCode;

  applyProductAttributes(payload, editForm, editingProduct);
  const description = editForm.description.trim();
  if (description !== (editingProduct.description ?? "")) payload.description = description;

  applyPricingAndLabel(payload, editForm, editingProduct, hasAutomaticLabel);

  // An inferred grade is display-only; never cascade it for a price edit.
  if (editForm.grade) payload.grade = editForm.grade;
  return payload;
}
function applyProductAttributes(
  payload: ProductEditPayload,
  editForm: Model["editForm"],
  editingProduct: NonNullable<Model["editingProduct"]>
) {
  const weight = editForm.weightPerBaleKg.trim() === "" ? null : Number(editForm.weightPerBaleKg);
  const previousWeight = editingProduct.weightPerBaleKg == null ? null : Number(editingProduct.weightPerBaleKg);
  if (weight !== previousWeight) payload.weightPerBaleKg = weight;

  const categoryId = editForm.categoryId ? Number(editForm.categoryId) : null;
  if (categoryId !== (editingProduct.categoryId ?? null)) payload.categoryId = categoryId;
  const source = editForm.source.trim() || null;
  if (source !== (editingProduct.source ?? null)) payload.source = source;
}

function applyPricingAndLabel(
  payload: ProductEditPayload,
  editForm: Model["editForm"],
  editingProduct: NonNullable<Model["editingProduct"]>,
  hasAutomaticLabel: boolean,
) {
  // An empty price input represents zero, not a null value or an instruction
  // to rewrite another field. Include prices only when their value changes.
  const selling = editForm.sellingPrice.trim();
  if (Number(selling || 0) !== Number(editingProduct.sellingPrice ?? 0)) payload.sellingPrice = selling || "0";

  const labelColor = editForm.labelDesignColor || null;
  if (!hasAutomaticLabel && labelColor !== (editingProduct.labelDesignColor ?? null)) payload.labelDesignColor = labelColor;
}
