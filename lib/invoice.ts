import { z } from "zod";

export const textFields = [
  "vendor_name", "vendor_address", "invoice_number", "po_number",
  "invoice_date", "due_date", "currency",
] as const;
export const amountFields = ["subtotal", "tax_amount", "total_amount"] as const;
export const fieldKeys = [...textFields, "line_items", ...amountFields] as const;
export type FieldKey = (typeof fieldKeys)[number];

export const labels: Record<FieldKey, string> = {
  vendor_name: "Supplier name", vendor_address: "Supplier address",
  invoice_number: "Invoice number", po_number: "PO number",
  invoice_date: "Invoice date", due_date: "Due date", currency: "Currency",
  line_items: "Line items", subtotal: "Subtotal", tax_amount: "Tax", total_amount: "Grand total",
};

export const confidenceSchema = z.object({
  confidence: z.enum(["high", "medium", "low"]),
  reason: z.string().nullable(),
});
export type Confidence = z.infer<typeof confidenceSchema>;

export const lineItemSchema = z.object({
  description: z.string().nullable(),
  quantity: z.number().nullable(),
  unit_price: z.number().nullable(),
  line_total: z.number().nullable(),
});
export type LineItem = z.infer<typeof lineItemSchema>;

const valueSchema = z.object({
  vendor_name: z.string().nullable(), vendor_address: z.string().nullable(),
  invoice_number: z.string().nullable(), po_number: z.string().nullable(),
  invoice_date: z.string().nullable(), due_date: z.string().nullable(),
  currency: z.string().nullable(), line_items: z.array(lineItemSchema),
  subtotal: z.number().nullable(), tax_amount: z.number().nullable(),
  total_amount: z.number().nullable(),
});
export const invoiceSchema = valueSchema.extend({
  evidence: z.record(z.enum(fieldKeys), confidenceSchema),
});
export type Invoice = z.infer<typeof invoiceSchema>;
export type Decision = "BLOCKED" | "NEEDS_REVIEW" | "SAFE_TO_APPROVE";

export const ledgerEntrySchema = z.object({
  id: z.string(),
  invoice: invoiceSchema,
  status: z.enum(["APPROVED", "FLAGGED"]),
  decision: z.enum(["BLOCKED", "NEEDS_REVIEW", "SAFE_TO_APPROVE"]),
  timestamp: z.iso.datetime(),
  note: z.string().nullable(),
});
export type LedgerEntry = z.infer<typeof ledgerEntrySchema>;

export const decisionLabels: Record<Decision, string> = {
  BLOCKED: "Blocked — Possible Duplicate",
  NEEDS_REVIEW: "Needs Human Review",
  SAFE_TO_APPROVE: "Safe to Approve",
};

export function amount(value: number | null, currency?: string | null) {
  if (value === null) return "—";
  const options: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  if (currency && /^[A-Za-z]{3}$/.test(currency)) {
    return new Intl.NumberFormat("en-GB", { ...options, style: "currency", currency }).format(value);
  }
  return new Intl.NumberFormat("en-GB", options).format(value);
}
