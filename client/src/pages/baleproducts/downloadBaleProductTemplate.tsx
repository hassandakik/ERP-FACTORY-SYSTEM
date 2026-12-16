// Extracted from ./useBaleProductsModel.tsx
import { useBaleProductsState } from "./useBaleProductsState";

export async function downloadBaleProductTemplate(toast: ReturnType<typeof useBaleProductsState>["toast"]) {
  const handleDownloadTemplate = async () => {
    try {
      const XLSX = await import("@/lib/excelHelper");
      const templateData = [
        {
          "Article Code": "HMD01000",
          Name: "Sample Product 1",
          Category: "Category A",
          Source: "Source A",
          "Weight Per Bale": "45",
          "Production Price": "100.00",
          "Selling Price": "120.00",
        },
        {
          "Article Code": "HMD02000",
          Name: "Sample Product 2",
          Category: "Category B",
          Source: "Source B",
          "Weight Per Bale": "50",
          "Production Price": "80.00",
          "Selling Price": "100.00",
        },
      ];
      const ws = XLSX.utils.json_to_sheet(templateData);
      ws["!cols"] = [{ wch: 15 }, { wch: 25 }, { wch: 20 }, { wch: 20 }, { wch: 16 }, { wch: 18 }, { wch: 18 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Bale Products");
      await XLSX.writeFile(wb, "bale_products_template.xlsx");
      toast({ title: "Template downloaded" });
    } catch {
      toast({ title: "Template download failed", description: "Failed to generate template", variant: "destructive" });
    }
  };
  return handleDownloadTemplate();
}
