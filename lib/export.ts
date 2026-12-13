import { textFields, amountFields, type Invoice, type LineItem } from "./invoice";

const itemKeys: (keyof LineItem)[] = ["description", "quantity", "unit_price", "line_total"];

function csvCell(value: string | number | null) {
  // Prefix spreadsheet formula-like supplier input before quoting the CSV cell.
  const text = String(value ?? "");
  const safe = typeof value === "string" && (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function exportInvoice(invoice: Invoice, format: "json" | "csv") {
  const { evidence, ...data } = invoice;
  const invoiceKeys = [...textFields, ...amountFields];
  const headers = [...invoiceKeys, ...itemKeys];
  const rows = (invoice.line_items.length ? invoice.line_items : [null]).map(item => [
    ...invoiceKeys.map(key => invoice[key]), ...itemKeys.map(key => item?.[key] ?? null),
  ]);
  const content = format === "json" ? JSON.stringify(data, null, 2)
    : [headers, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: format === "json" ? "application/json" : "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${(invoice.invoice_number || "invoice").replace(/[^a-zA-Z0-9_-]/g, "_")}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
