import { fieldKeys, type FieldKey, type Invoice, type LineItem } from "./invoice";

// Accept UK-style amounts plus plain decimals. A value must appear in the source text.
const numberToken = String.raw`[+-]?(?:[£€$]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const amountColumn = new RegExp(String.raw`^(.+?)\s+(${numberToken})\s+(${numberToken})\s+(${numberToken})$`);
const dateToken = String.raw`(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})`;

function number(value?: string) {
  if (!value) return null;
  const numeric = Number(value.replace(/[£€$,\s]/g, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

function normalizeDate(value: string | null) {
  if (!value) return null;
  const parts = value.split(/[-/]/);
  if (parts.length === 3) {
    const [year, month, day] = parts[0].length === 4 ? parts : [parts[2], parts[1], parts[0]];
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const [day, month, year] = value.split(/\s+/);
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const monthIndex = months.indexOf(month.slice(0, 3).toLowerCase());
  return monthIndex < 0 ? null : `${year}-${String(monthIndex + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function readLineItems(lines: string[]): LineItem[] {
  let inTable = false;
  const items: LineItem[] = [];
  for (const line of lines) {
    if (/\b(?:description|item)\b.*\b(?:qty|quantity)\b/i.test(line)) { inTable = true; continue; }
    if (/^(?:sub[ -]?total|tax|vat|grand\s+total|total\s+due|total)\b/i.test(line)) inTable = false;
    if (!inTable) continue;
    const columns = line.match(amountColumn);
    if (columns) {
      items.push({
        description: columns[1].trim(), quantity: number(columns[2]),
        unit_price: number(columns[3]), line_total: number(columns[4]),
      });
    }
  }
  return items;
}

function printedCurrency(text: string) {
  const explicit = text.match(/\b(GBP|EUR|USD|CAD|AUD|NZD|CHF|INR)\b/i)?.[1];
  if (explicit) return explicit.toUpperCase();
  if (text.includes("£")) return "GBP";
  if (text.includes("€")) return "EUR";
  return null;
}

export function parseOcrInvoice(raw: string): Invoice {
  const text = raw.replace(/[‐‑‒–−]/g, "-");
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const read = (label: string, value: string) => {
    const pattern = new RegExp(`(?:^|\\b)${label}\\s*[:#.]?\\s*(${value})`, "i");
    for (const line of lines) {
      const match = line.match(pattern);
      if (match) return match[1];
    }
    return null;
  };
  const amountAt = (label: string) => {
    const pattern = new RegExp(String.raw`^${label}\s*[:.]?\s*(?:[A-Z]{3}\s+)?(${numberToken})\s*$`, "i");
    for (const line of [...lines].reverse()) {
      const match = line.match(pattern);
      if (match) return number(match[1]);
    }
    return null;
  };

  const headerEnd = lines.findIndex(line => /^(?:bill\s+to|invoice\s+(?:no\b|number\b|date\b|#)|po\s+number\b|date\s*:)/i.test(line));
  const header = lines.slice(0, headerEnd < 0 ? 4 : Math.min(5, headerEnd))
    .map(line => line.replace(/\s+\b(?:tax\s+)?invoice\s*$/i, "").trim())
    .filter(line => /[a-z]{2}/i.test(line) && !/^(?:tax\s+)?invoice$/i.test(line));
  const vendorName = read("supplier(?: name)?|vendor(?: name)?", String.raw`[^:]+$`) ?? header[0] ?? null;
  const vendorAddress = read("supplier address|vendor address", String.raw`[^:]+$`)
    ?? header.slice(1).find(line => /\d/.test(line) && !/^(?:vat|tax|company|tel|phone|email)\b/i.test(line)) ?? null;
  const invoiceNumber = read(
    "invoice\\s*(?:number\\b|no\\.?\\b|#|ref(?:erence)?\\b)", String.raw`[A-Z0-9][A-Z0-9/-]*`,
  );
  const poNumber = read(
    "(?:purchase\\s+order(?:\\s+(?:number|no\\.?)\\b)?|p\\.?o\\.?\\s*(?:number\\b|no\\.?\\b|#))",
    String.raw`[A-Z0-9][A-Z0-9/-]*`,
  );
  const values = {
    vendor_name: vendorName,
    vendor_address: vendorAddress,
    invoice_number: invoiceNumber,
    po_number: poNumber,
    invoice_date: normalizeDate(read("invoice\\s+date\\b", dateToken)),
    due_date: normalizeDate(read("(?:payment\\s+)?due\\s+date\\b", dateToken)),
    currency: printedCurrency(text),
    line_items: readLineItems(lines),
    subtotal: amountAt("sub[ -]?total"),
    tax_amount: amountAt(String.raw`(?:(?:sales\s+)?tax|vat)(?:\s*\(?\d+(?:\.\d+)?%\)?)?`),
    total_amount: amountAt(String.raw`(?:grand\s+total|invoice\s+total|total\s+due|amount\s+due|balance\s+due|total)`),
  };
  const evidence = Object.fromEntries(fieldKeys.map((field: FieldKey) => {
    const value = values[field];
    const found = Array.isArray(value) ? value.length > 0 : value !== null;
    return [field, found
      ? { confidence: "medium", reason: "Read by on-device OCR. Check against the source." }
      : { confidence: "low", reason: "No matching text was recognised by on-device OCR." }];
  })) as Invoice["evidence"];

  return { ...values, evidence };
}
