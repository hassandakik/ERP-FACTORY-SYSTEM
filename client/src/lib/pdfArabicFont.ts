import type { jsPDF } from "jspdf";
import { shellText } from "@/i18n/catalog/shell";

export const ARABIC_FONT = "Amiri";

/** The fonts of a PDF file have no Arabic letters; this adds one that has, for a document that needs it. */
export async function addArabicFont(doc: jsPDF): Promise<void> {
  const response = await fetch("/fonts/amiri-regular.ttf");
  if (!response.ok) throw new Error(shellText("shell.couldNotLoadTheData"));
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let start = 0; start < bytes.length; start += 32768) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 32768));
  }
  doc.addFileToVFS("Amiri-Regular.ttf", btoa(binary));
  doc.addFont("Amiri-Regular.ttf", ARABIC_FONT, "normal");
}
