import { spreadsheetImportLimitBytes, sizeLimitLabel } from "@shared/fileSizePolicy";
import { labelSet } from "@/i18n/labelSet";
import { factoryContainersText } from "@/i18n/catalog/factory-containers";
/**
 * XLSX-only import and a blank Excel template for loading-specific extra items.
 * No rows touch the original customer proforma.
 */

export type ContainerExtraImportRow = {
  articleCode: string;
  quantity: number;
  priceInput: string;
};

/** Names of the price sources; the raw words stay the ones the panel compares. */
export const PRICE_SOURCE_LABELS: Readonly<Record<string, string>> = labelSet(
  {
    Manual: "factory-containers.manual2",
    Agreed: "factory-containers.agreed2",
    Selling: "factory-containers.selling2",
    Unpriced: "factory-containers.unpriced",
  },
  factoryContainersText
);

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function asNumber(value: unknown): number {
  if (typeof value === "number") return value;
  return Number(
    String(value ?? "")
      .trim()
      .replace(/[$,]/g, "")
  );
}

export async function parseContainerExtraExcel(file: File, role?: string | null): Promise<ContainerExtraImportRow[]> {
  const XLSX = await import("@/lib/excelHelper");
  if (!/\.xlsx$/i.test(file.name)) throw new Error(factoryContainersText("factory-containers.chooseAnXlsxExcel"));
  if (file.size > spreadsheetImportLimitBytes(role))
    throw new Error(
      factoryContainersText("factory-containers.workbookIsTooLarge", {
        sizeLimitLabel: String(sizeLimitLabel(spreadsheetImportLimitBytes(role))),
      })
    );
  const book = await XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) throw new Error(factoryContainersText("factory-containers.excelWorkbookHasNo"));
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const headerNames = Object.keys(rows[0] ?? {});
  const headerFor = (...aliases: string[]) => headerNames.find((header) => aliases.includes(normalizeHeader(header)));
  const codeHeader = headerFor("articlecode", "code", "productcode");
  const qtyHeader = headerFor("quantity", "qty", "extrabales", "bales", "expectedqty");
  const priceHeader = headerFor("priceperbaleoptional", "priceperbale", "price", "sellingprice", "manualprice");
  if (!codeHeader || !qtyHeader) throw new Error(factoryContainersText("factory-containers.excelMustHaveArticle"));
  const imported: ContainerExtraImportRow[] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const code = String(row[codeHeader] ?? "")
      .trim()
      .toUpperCase();
    const qtyValue = row[qtyHeader];
    const optionalPrice = priceHeader ? row[priceHeader] : "";
    if (!code && String(qtyValue ?? "").trim() === "" && String(optionalPrice ?? "").trim() === "") return;
    const qty = asNumber(qtyValue);
    if (!code || code.length > 100 || !Number.isSafeInteger(qty) || qty < 1 || qty > 100000)
      throw new Error(factoryContainersText("factory-containers.excelRowEnterAn", { value: String(index + 2) }));
    if (seen.has(code))
      throw new Error(
        factoryContainersText("factory-containers.excelRowDuplicateCombine", {
          value: String(index + 2),
          code: String(code),
        })
      );
    seen.add(code);
    const priceInput = String(optionalPrice ?? "")
      .trim()
      .replace(/[$,]/g, "");
    if (priceInput && (!/^\d+(?:\.\d{1,4})?$/.test(priceInput) || Number(priceInput) > 99999999))
      throw new Error(factoryContainersText("factory-containers.excelRowPriceMust", { value: String(index + 2) }));
    imported.push({ articleCode: code, quantity: qty, priceInput });
  });
  if (imported.length < 1 || imported.length > 500)
    throw new Error(factoryContainersText("factory-containers.excelMustContainBetween"));
  return imported;
}

export async function downloadContainerExtraTemplate(): Promise<void> {
  const XLSX = await import("@/lib/excelHelper");
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    [
      factoryContainersText("factory-containers.articleCode"),
      factoryContainersText("factory-containers.quantity"),
      factoryContainersText("factory-containers.pricePerBaleOptional2"),
    ],
  ]);
  ws["!cols"] = [{ wch: 24 }, { wch: 18 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, ws, "Additional Items");
  const guide = XLSX.utils.aoa_to_sheet([
    [factoryContainersText("factory-containers.additionalContainerItemsInstru")],
    [factoryContainersText("factory-containers.fillArticleCodeAnd")],
    [factoryContainersText("factory-containers.pricePerBaleIs")],
    [factoryContainersText("factory-containers.ifNeitherPriceExists")],
    [factoryContainersText("factory-containers.youCanEnterA")],
    [factoryContainersText("factory-containers.oneRowPerArticle")],
    [factoryContainersText("factory-containers.onlyTheSelectedLoading")],
  ]);
  guide["!cols"] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(wb, guide, "Instructions");
  await XLSX.writeFile(wb, "container-additional-items-template.xlsx");
}
