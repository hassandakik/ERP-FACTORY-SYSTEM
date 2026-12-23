/** Browser printing of bale labels: one window for the paper sheet, one for the stickers. */
import { getPaperFormat } from "@/components/LabelPrintSettings";
import {
  type A4DesignColor,
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  type LabelData,
} from "@/lib/labelHtml";

/** Prints the window once every image has loaded or failed (immediately when it has none). */
export function printWhenImagesLoad(target: Window, delayMs: number) {
  const images = Array.from(target.document.images);
  const print = () => setTimeout(() => target.print(), delayMs);
  let waiting = images.length;
  if (waiting === 0) print();
  const settled = () => {
    waiting--;
    if (waiting === 0) print();
  };
  for (const image of images) {
    if (image.complete) settled();
    else image.onload = image.onerror = settled;
  }
}

export function paperLabelsHtml(labels: LabelData[], designColor?: A4DesignColor) {
  return getPaperFormat() === "A5" ? generateA5LabelsHtml(labels) : generateCombinedLabelsHtml(labels, designColor);
}

function openWith(html: string, size: string) {
  const target = window.open("", "_blank", size);
  if (!target) return null;
  target.document.write(html);
  target.document.close();
  target.focus();
  return target;
}

/** Opens and prints the paper sheet and the sticker sheet; false when the browser blocked both. */
export function openLabelPrintWindows(labels: LabelData[], designColor?: A4DesignColor): boolean {
  const paper = openWith(paperLabelsHtml(labels, designColor), "width=800,height=900");
  if (paper) setTimeout(() => paper.print(), 500);
  const stickers = openWith(generateStickerLabelsHtml(labels), "width=400,height=600");
  if (stickers) printWhenImagesLoad(stickers, 300);
  return Boolean(paper || stickers);
}
