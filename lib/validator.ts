import { labels, type Decision, type FieldKey, type Invoice } from "./invoice";

export type Check = { title: string; detail: string; result: "pass" | "review" | "block" | "skipped" };
export type Validation = { status: Decision; checks: Check[] };
type Candidate = { invoice: Pick<Invoice, "vendor_name" | "invoice_number" | "invoice_date" | "total_amount"> };

const required = ["vendor_name", "invoice_number", "invoice_date", "total_amount"] as const;
const critical: FieldKey[] = [...required, "line_items", "subtotal", "tax_amount", "currency"];
const day = 86_400_000;
const tolerance = 0.02;

function normalize(value: string | null) {
  return (value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function dateOnly(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : null;
}

function localDate(now: Date) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

function present(value: string | number | null) {
  return typeof value === "number" ? Number.isFinite(value) : Boolean(value?.trim());
}

function decimals(value: number) {
  return value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 8 });
}

function reconcile(title: string, expected: number | null, extracted: number | null): Check {
  if (expected === null || extracted === null || !Number.isFinite(expected) || !Number.isFinite(extracted)) {
    return { title, detail: "A printed amount or calculation input is missing.", result: "review" };
  }
  // Absorb floating-point representation noise at exactly two cents.
  const mismatch = Math.abs(expected - extracted) > tolerance + Number.EPSILON * Math.max(1, Math.abs(expected), Math.abs(extracted)) * 2;
  return {
    title,
    detail: `Expected ${decimals(expected)} · invoice shows ${decimals(extracted)}`,
    result: mismatch ? "review" : "pass",
  };
}

export function validateInvoice(
  invoice: Invoice, ledger: readonly Candidate[], now = new Date(), transcriptionVerified = false,
): Validation {
  const checks: Check[] = [];
  const vendor = normalize(invoice.vendor_name);
  const reference = normalize(invoice.invoice_number);
  const invoiceDate = dateOnly(invoice.invoice_date);
  const dueDate = dateOnly(invoice.due_date);
  const total = invoice.total_amount;

  // Compare against saved approvals and flagged records. Exact references take precedence.
  const sameVendor = vendor ? ledger.filter(({ invoice: saved }) => normalize(saved.vendor_name) === vendor) : [];
  const exact = reference ? sameVendor.find(({ invoice: saved }) => normalize(saved.invoice_number) === reference) : undefined;
  const near = invoiceDate !== null && total !== null ? sameVendor.find(({ invoice: saved }) => {
    const savedDate = dateOnly(saved.invoice_date);
    return savedDate !== null && total === saved.total_amount && Math.abs(invoiceDate - savedDate) <= 3 * day;
  }) : undefined;
  const match = exact ?? near;
  if (match) {
    checks.push({
      title: exact ? "Exact duplicate detected" : "Near duplicate detected",
      detail: `Matches ledger invoice ${match.invoice.invoice_number || "without a reference"} from ${match.invoice.vendor_name}. ${exact ? "Supplier and reference match." : "Supplier and amount match, with dates within 3 days."}`,
      result: "block",
    });
  } else {
    const canCompare = vendor && (reference || (invoiceDate !== null && total !== null));
    checks.push({
      title: "Duplicate screening",
      detail: canCompare ? "No matching ledger invoice found." : "Supplier and comparison details are incomplete.",
      result: canCompare ? "pass" : "skipped",
    });
  }

  for (const field of [...required, "po_number", "currency"] as const) {
    const available = present(invoice[field]);
    checks.push({ title: labels[field], detail: available ? "Present on the reviewed invoice." : `${labels[field]} is missing.`, result: available ? "pass" : "review" });
  }

  if (!invoice.line_items.length) {
    checks.push({ title: "Line-item reconciliation", detail: "No line items available to reconcile.", result: "review" });
  }
  for (const [index, item] of invoice.line_items.entries()) {
    const expected = item.quantity !== null && item.unit_price !== null ? item.quantity * item.unit_price : null;
    checks.push(reconcile(`Line ${index + 1} calculation`, expected, item.line_total));
  }
  const lines = invoice.line_items;
  const subtotal = lines.length && lines.every(item => item.line_total !== null)
    ? lines.reduce((sum, item) => sum + (item.line_total ?? 0), 0) : null;
  checks.push(reconcile("Subtotal reconciliation", subtotal, invoice.subtotal));
  checks.push(reconcile("Grand total reconciliation",
    invoice.subtotal !== null && invoice.tax_amount !== null ? invoice.subtotal + invoice.tax_amount : null, total));

  const dateProblem = invoice.invoice_date && invoiceDate === null ? "Invoice date is invalid."
    : invoice.due_date && dueDate === null ? "Due date is invalid."
    : invoiceDate !== null && invoiceDate > localDate(now) ? "Invoice date is in the future."
    : invoiceDate !== null && dueDate !== null && dueDate < invoiceDate ? "Due date precedes the invoice date." : "";
  checks.push({
    title: "Date sanity",
    detail: dateProblem || (invoiceDate !== null ? "Available dates are in chronological order." : "Invoice date is needed to check chronology."),
    result: dateProblem ? "review" : invoiceDate !== null ? "pass" : "skipped",
  });
  checks.push({
    title: "Supervisor threshold",
    detail: total === null ? "Grand total is needed to apply the threshold."
      : total >= 10_000 ? "A total of 10,000 or more requires supervisor sign-off." : "Grand total is below 10,000.",
    result: total === null ? "skipped" : total >= 10_000 ? "review" : "pass",
  });

  if (transcriptionVerified) {
    checks.push({ title: "Transcription verified", detail: "The clerk confirmed the invoice fields against the source.", result: "pass" });
  } else {
    for (const field of critical) {
      const evidence = invoice.evidence[field];
      if (evidence.confidence === "high") continue;
      checks.push({
        title: `${labels[field]} confidence`,
        detail: `${evidence.confidence === "medium" ? "Medium" : "Low"} AI confidence. ${evidence.reason || "Check this field against the invoice."}`,
        result: "review",
      });
    }
    if (critical.every(field => invoice.evidence[field].confidence === "high")) {
      checks.push({ title: "Extraction confidence", detail: "All critical fields have high AI confidence.", result: "pass" });
    }
  }
  const status = checks.some(check => check.result === "block") ? "BLOCKED"
    : checks.some(check => check.result === "review") ? "NEEDS_REVIEW" : "SAFE_TO_APPROVE";
  return { status, checks };
}
