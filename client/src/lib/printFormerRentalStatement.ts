import { printDocument } from "@/lib/printDocument";
import { formerStatementTables, type FormerRentalStatement } from "@shared/formerRentalStatement";
const HTML_ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string | number) => String(value).replace(/[&<>"']/g, (c) => HTML_ENTITIES[c] ?? c);
export function printFormerRentalStatement(data: FormerRentalStatement, display: (value: string | number) => string) {
  const html = formerStatementTables(data)
    .map(
      (t) =>
        "<h2>" +
        escapeHtml(t.title) +
        "</h2><table><thead><tr>" +
        t.headers.map((h) => "<th>" + escapeHtml(h) + "</th>").join("") +
        "</tr></thead><tbody>" +
        t.rows
          .map((row) => "<tr>" + row.map((c) => "<td>" + escapeHtml(display(c)) + "</td>").join("") + "</tr>")
          .join("") +
        "</tbody></table>"
    )
    .join("");
  printDocument(
    "<!doctype html><html><head><meta charset='utf-8'><title>Former tenant statement</title><style>body{font:12px Arial;color:#111;padding:16px}table{width:100%;border-collapse:collapse;margin-bottom:18px}td,th{border:1px solid #ddd;padding:6px;text-align:left;white-space:pre-wrap}th{background:#eee}tr{break-inside:avoid}h2{font-size:15px}</style></head><body><h1>Former tenant statement</h1>" +
      html +
      "</body></html>"
  );
}
