import { fieldKeys, type Invoice, type LineItem } from "./invoice";

const digits = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const amountToken = String.raw`(?:(?:[+-]?\s*[£€$]?|[£€$]\s*[+-]?)\s*${digits}|\(\s*[£€$]?\s*${digits}\s*\))`;
const dateToken = String.raw`(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{1,2}\s+[A-Za-z]+\.?\s+\d{4})`;
const referenceToken = String.raw`(?!(?:number|no|ref|reference|date|due|invoice|po|purchase|currency|subtotal|total|amount|payment|balance)(?=\s|:|$))[A-Z0-9][A-Z0-9._/-]*`;
const currencies = String.raw`(?:GBP|EUR|USD|CAD|AUD|NZD|CHF|INR)`;
const subtotalLabel = String.raw`(?:sub[ -]?total|net\s+(?:total|amount)|total\s+(?:before\s+tax|excl\.?\s+(?:vat|tax)))`;
const taxLabel = String.raw`(?:(?:sales\s+)?tax|vat)(?:\s+(?:total|amount))?(?:\s*\(?\d+(?:\.\d+)?\s*%\)?)?`;
const grandLabel = String.raw`(?:(?:grand|invoice)\s+total|total\s+(?:due|payable|incl\.?\s+(?:vat|tax)))`;
const dueLabel = String.raw`(?:(?:amount|balance)\s+due|amount\s+payable)`;
const totalBoundary = new RegExp(String.raw`^(?:${subtotalLabel}|${taxLabel}|${grandLabel}|${dueLabel}|total)\b`, "i");
const referenceLabel = String.raw`(?:inv(?:oice)?\.?\s*(?:number|no\.?|ref(?:erence)?|id)|document\s+(?:number|no\.?|ref(?:erence)?))`;

function printedNumber(value?: string) {
  if (!value) return null;
  const clean = value.replace(/[£€$,\s]/g, "");
  const numeric = Number(clean.startsWith("(") ? "-" + clean.slice(1, -1) : clean);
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

function readLabel(lines: string[], label: string, value: string) {
  const pattern = new RegExp(String.raw`(?:^|\s{2,})(?:${label})(?:\s*[:#]\s*|\s+)(${value})`, "i");
  for (const line of lines) {
    const match = line.match(pattern);
    if (match) return match[1].trim();
  }
  return null;
}

function printedTotal(lines: string[], label: string) {
  const pattern = new RegExp(
    String.raw`^(?:${label})\s*[:.]?\s*(?:${currencies}\s+)?(${amountToken})(?:\s+${currencies})?\s*$`, "i",
  );
  for (const line of [...lines].reverse()) {
    const match = line.match(pattern);
    if (match) return printedNumber(match[1]);
  }
  return null;
}

function lineColumns(line: string) {
  if (!/\b(?:description|items?|services?)\b/i.test(line) || !/\b(?:amount|total|extended|net)\b/i.test(line)) return null;
  return {
    quantity: /\b(?:qty|quantity|units)\b/i.test(line),
    unitPrice: /\b(?:price|rate|unit cost)\b/i.test(line),
  };
}

function readLineItems(lines: string[]): LineItem[] {
  let columns: ReturnType<typeof lineColumns> = null;
  let row: RegExp | null = null;
  const items: LineItem[] = [];
  for (const line of lines) {
    const header = lineColumns(line);
    if (header && !totalBoundary.test(line)) {
      columns = header;
      const numericColumns = 1 + Number(header.quantity) + Number(header.unitPrice);
      row = new RegExp(String.raw`^(.+?)${String.raw`\s+(${amountToken})`.repeat(numericColumns)}$`);
      continue;
    }
    if (totalBoundary.test(line) || /^(?:payment\s+terms|notes|bank\s+details)\b/i.test(line)) {
      columns = null;
      row = null;
    }
    if (!columns || !row) continue;
    const match = line.match(row);
    if (!match) continue;
    const [, description, first, second] = match;
    items.push({
      description: description.trim(),
      quantity: columns.quantity ? printedNumber(first) : null,
      unit_price: columns.unitPrice ? printedNumber(columns.quantity ? second : first) : null,
      line_total: printedNumber(match.at(-1)),
    });
  }
  return items;
}

function printedCurrency(lines: string[], text: string) {
  const labelled = readLabel(lines, String.raw`(?:invoice\s+)?currency`, currencies);
  if (labelled) return labelled.toUpperCase();
  const explicit = new Set(text.match(new RegExp(String.raw`\b${currencies}\b`, "gi"))?.map(code => code.toUpperCase()));
  if (explicit.size) return explicit.size === 1 ? explicit.values().next().value ?? null : null;
  if (text.includes("£") && !text.includes("€")) return "GBP";
  if (text.includes("€") && !text.includes("£")) return "EUR";
  return null;
}

function supplierHeader(lines: string[]) {
  const recipient = lines.findIndex(line => /^(?:bill\s+to|ship\s+to|customer\s*:|sold\s+to)\b/i.test(line));
  return lines.slice(0, recipient < 0 ? 10 : Math.min(10, recipient))
    .map(line => line.replace(/\s{2,}(?:tax\s+)?invoice\b.*$/i, "").trim())
    .filter(line => /[a-z]{2}/i.test(line) &&
      !/^(?:(?:tax\s+)?invoice\b|inv\.?\s*(?:date|no|number)\b|document\s+(?:ref|number)\b|p\.?o\.?\s+(?:no|number)\b|supplier\b|vendor\b|purchase\s+order\b|issued\b|date\b|due\b|payment\b|currency\b|vat\b|tax\b|company\s+(?:no|number)\b|tel\b|phone\b|email\b)/i.test(line));
}

export function parseOcrInvoice(raw: string, reader: "device" | "pdf-text" = "device"): Invoice {
  const text = raw.replace(/[‐‑‒–−]/g, "-");
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const tableStart = lines.findIndex(line => lineColumns(line) !== null);
  const metadata = lines.slice(0, tableStart < 0 ? 25 : tableStart);
  const header = supplierHeader(metadata);
  const vendorName = metadata.find(line => /^(?:supplier|vendor|seller)(?:\s+name)?\s*:\s*\S/i.test(line))
      ?.replace(/^(?:supplier|vendor|seller)(?:\s+name)?\s*:\s*/i, "").split(/\s{2,}/)[0] ||
    header.find(line => !/^\d/.test(line)) || null;
  const vendorAddress = readLabel(metadata, String.raw`(?:supplier|vendor|seller)\s+address`, String.raw`.+?(?=\s{2,}|$)`)
    ?? header.slice(1).find(line => /^\d/.test(line) && /[a-z]{2}/i.test(line)) ?? null;
  const documentTitleRef = metadata.map(line => line.match(/^\s*(?:tax\s+)?invoice\s+([A-Z0-9][A-Z0-9._/-]*)\s*$/i)?.[1])
    .find(value => value && /\d/.test(value));
  const invoiceNumber = readLabel(metadata, referenceLabel, referenceToken)
    ?? metadata.map(line => line.match(/^\s*(?:tax\s+)?invoice\s*#\s*([A-Z0-9][A-Z0-9._/-]*)/i)?.[1]).find(Boolean)
    ?? documentTitleRef ?? null;
  const poNumber = readLabel(metadata, String.raw`(?:purchase\s+order|p\.?o\.?)\s+(?:number|no\.?|ref)`, referenceToken)
    ?? readLabel(metadata, String.raw`(?:purchase\s+order|p\.?o\.?)(?=\s*[:#])`, referenceToken);
  const values = {
    vendor_name: vendorName,
    vendor_address: vendorAddress,
    invoice_number: invoiceNumber,
    po_number: poNumber,
    invoice_date: normalizeDate(readLabel(metadata, String.raw`(?:inv(?:oice)?\.?\s+date|issue\s+date|date\s+of\s+issue|issued(?:\s+on)?)`, dateToken)),
    due_date: normalizeDate(readLabel(metadata, String.raw`(?:(?:payment\s+)?due(?:\s+(?:date|on))?|payable\s+by)`, dateToken)),
    currency: printedCurrency(metadata, text),
    line_items: readLineItems(lines),
    subtotal: printedTotal(lines, subtotalLabel),
    tax_amount: printedTotal(lines, taxLabel),
    total_amount: printedTotal(lines, grandLabel) ?? printedTotal(lines, "total") ?? printedTotal(lines, dueLabel),
  };
  const evidence = Object.fromEntries(fieldKeys.map(field => {
    const value = values[field];
    const found = Array.isArray(value) ? value.length > 0 : value !== null;
    if (!found) return [field, { confidence: "low", reason: "No matching text was found in the document." }];
    return reader === "pdf-text"
      ? [field, { confidence: "high", reason: "Read from the PDF's selectable text." }]
      : [field, { confidence: "medium", reason: "Read on this device. Check against the source." }];
  })) as Invoice["evidence"];

  return { ...values, evidence };
}
