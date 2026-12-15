import type ExcelJS from "exceljs";
import { exportNoCostPdf } from "./containerNoCostPdf";
import { createContainerExportHelpers } from "./createContainerExportHelpers";
import { createFullExportSheetPreparer } from "./createFullExportSheetPreparer";

// prettier-ignore
(() => {
const FULL_EXPORT_HEADERS = ["CODE", "NAME", "QTY", "RATE", "VALUE"] as const;
let workbookEnhancementInstalled = false;

const containerExportHelpers = createContainerExportHelpers(FULL_EXPORT_HEADERS);
const { collectFullExportCharges, currentContainerId, supplierLabel, containerNumber, truckNumber, fetchContainerExportData, applyBorder, styleTitleRow, styleInfoRow, styleHeaderRow, isSimpleFullExportSheet, readFullExportRows } = containerExportHelpers;

const fullExportSheetPreparer = createFullExportSheetPreparer({ isSimpleFullExportSheet, readFullExportRows, supplierLabel, styleTitleRow, containerNumber, truckNumber, styleInfoRow, styleHeaderRow, applyBorder, collectFullExportCharges });
const { prepareFullExportSheet } = fullExportSheetPreparer;

async function installWorkbookEnhancement(): Promise<void> {
  if (workbookEnhancementInstalled) return;
  workbookEnhancementInstalled = true;

  const { ExcelJS: ClientExcelJS } = await import("./excelHelper");
  const BaseWorkbook = ClientExcelJS.Workbook;

  class ContainerExportWorkbook extends BaseWorkbook {
    private containerItemsWorksheet: ExcelJS.Worksheet | null = null;
    private fullExportWriteHookInstalled = false;

    override addWorksheet(
      name?: string,
      options?: Partial<ExcelJS.AddWorksheetOptions>
    ): ExcelJS.Worksheet {
      const worksheet = super.addWorksheet(name, options);
      if (name === "Container Items") {
        this.containerItemsWorksheet = worksheet;
        this.installFullExportWriteHook();
      }
      return worksheet;
    }

    private installFullExportWriteHook(): void {
      if (this.fullExportWriteHookInstalled) return;
      this.fullExportWriteHookInstalled = true;
      const previousWriteBuffer = this.xlsx.writeBuffer.bind(this.xlsx);

      this.xlsx.writeBuffer = async () => {
        const worksheet = this.containerItemsWorksheet;
        if (worksheet && isSimpleFullExportSheet(worksheet)) {
          const containerId = currentContainerId();
          const metadata = containerId ? await fetchContainerExportData(containerId).catch(() => null) : null;
          prepareFullExportSheet(worksheet, metadata);
        }
        return previousWriteBuffer();
      };
    }
  }

  const patchableExcelJS: { Workbook: typeof BaseWorkbook } = ClientExcelJS;
  patchableExcelJS.Workbook = ContainerExportWorkbook;
}

const nativePrint = window.print.bind(window);
window.print = () => {
  const containerId = currentContainerId();
  if (!containerId) {
    nativePrint();
    return;
  }
  void exportNoCostPdf(containerId).catch(() => nativePrint());
};

if (currentContainerId()) {
  void installWorkbookEnhancement();
}

document.addEventListener(
  "click",
  (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-testid="button-export-dropdown"]')) {
      void installWorkbookEnhancement();
    }
  },
  true
);
})();
