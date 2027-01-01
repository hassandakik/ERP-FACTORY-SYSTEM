import type ExcelJS from "exceljs";
import { ExcelJS as ClientExcelJS } from "./excelHelper";
import { currentContainerId } from "./currentContainerId";
import { createContainerExportHelpers } from "./createContainerExportHelpers";
import { createFullExportSheetPreparer } from "./createFullExportSheetPreparer";

const FULL_EXPORT_HEADERS = ["CODE", "NAME", "QTY", "RATE", "VALUE"] as const;

const containerExportHelpers = createContainerExportHelpers(FULL_EXPORT_HEADERS);
const {
  collectFullExportCharges,
  supplierLabel,
  containerNumber,
  truckNumber,
  fetchContainerExportData,
  applyBorder,
  styleTitleRow,
  styleInfoRow,
  styleHeaderRow,
  isSimpleFullExportSheet,
  readFullExportRows,
} = containerExportHelpers;

const fullExportSheetPreparer = createFullExportSheetPreparer({
  isSimpleFullExportSheet,
  readFullExportRows,
  supplierLabel,
  styleTitleRow,
  containerNumber,
  truckNumber,
  styleInfoRow,
  styleHeaderRow,
  applyBorder,
  collectFullExportCharges,
});
const { prepareFullExportSheet } = fullExportSheetPreparer;

/** Makes every new workbook turn its plain "Container Items" sheet into the supplier document when it is saved. */
export function installContainerExportWorkbook(): void {
  const BaseWorkbook = ClientExcelJS.Workbook;

  class ContainerExportWorkbook extends BaseWorkbook {
    private containerItemsWorksheet: ExcelJS.Worksheet | null = null;
    private fullExportWriteHookInstalled = false;

    override addWorksheet(name?: string, options?: Partial<ExcelJS.AddWorksheetOptions>): ExcelJS.Worksheet {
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

  Object.assign(ClientExcelJS, { Workbook: ContainerExportWorkbook });
}
