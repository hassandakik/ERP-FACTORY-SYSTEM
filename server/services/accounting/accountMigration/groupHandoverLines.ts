import { type HandoverSourceLine } from "./statementHandoverPlan";
import { previewStatementHandoverTx } from "./statementHandoverPreview";
export function groupHandoverLines(preview: Awaited<ReturnType<typeof previewStatementHandoverTx>>) {
  const byVoucher = new Map<
    number,
    { voucher: (typeof preview.lines)[number]["voucher"]; lines: HandoverSourceLine[] }
  >();
  for (const hit of preview.lines) {
    const group = byVoucher.get(hit.voucher.id) ?? { voucher: hit.voucher, lines: [] };
    group.lines.push(hit.entry as HandoverSourceLine);
    byVoucher.set(hit.voucher.id, group);
  }
  return byVoucher.values();
}
