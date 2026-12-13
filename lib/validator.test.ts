import { describe, expect, it } from "vitest";
import { samples, seedLedger } from "./demo";
import { validateInvoice } from "./validator";

const [clean, duplicate, messy] = samples;
const today = new Date(2026, 2, 1);
const findings = (result: ReturnType<typeof validateInvoice>) =>
  result.checks.filter(check => check.result === "block" || check.result === "review");

describe("validateInvoice", () => {
  it("approves a fully reconciled invoice with high confidence", () => {
    const result = validateInvoice(clean.invoice, seedLedger, today);
    expect(result.status).toBe("SAFE_TO_APPROVE");
    expect(findings(result)).toEqual([]);
  });

  it("blocks an exact reference and vendor match after normalization, regardless of amount", () => {
    const result = validateInvoice({
      ...duplicate.invoice, invoice_number: " ng 2026.014 ", vendor_name: "NORTHGATE Grounds, Ltd.",
      total_amount: 1200,
    }, seedLedger, today);
    expect(result.status).toBe("BLOCKED");
    expect(findings(result)).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "Exact duplicate detected", result: "block" }),
    ]));
  });

  it.each(["2026-02-03", "2026-02-09"])("blocks a mistyped reference within the inclusive date window (%s)", invoice_date => {
    const result = validateInvoice({ ...duplicate.invoice, invoice_number: "NG-2026-O14", invoice_date }, seedLedger, today);
    expect(result.status).toBe("BLOCKED");
    expect(findings(result)[0].title).toBe("Near duplicate detected");
  });

  it.each([
    { invoice_date: "2026-02-10" },
    { total_amount: 3024.01 },
    { vendor_name: "Southgate Grounds Ltd" },
  ])("does not flag a near duplicate when a match condition fails (%j)", edit => {
    const result = validateInvoice({ ...duplicate.invoice, invoice_number: "NG-2026-O14", ...edit }, seedLedger, today);
    expect(result.status).not.toBe("BLOCKED");
  });

  it("reports the printed line math, the grand total mismatch and the missing PO", () => {
    const result = validateInvoice(messy.invoice, seedLedger, today);
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(findings(result)).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "PO number" }),
      expect.objectContaining({ title: "Line 1 calculation", detail: "Expected 680.00 · invoice shows 660.00" }),
      expect.objectContaining({ title: "Grand total reconciliation", detail: "Expected 906.00 · invoice shows 920.00" }),
    ]));
  });

  it("reports subtotal mismatches with expected and printed amounts", () => {
    const result = validateInvoice({ ...clean.invoice, subtotal: 481 }, seedLedger, today);
    expect(findings(result)).toContainEqual({
      title: "Subtotal reconciliation", detail: "Expected 480.00 · invoice shows 481.00", result: "review",
    });
  });

  it("accepts exactly two cents of difference and leaves the source unchanged", () => {
    const edited = { ...clean.invoice, total_amount: 576.02 };
    expect(validateInvoice(edited, seedLedger, today).status).toBe("SAFE_TO_APPROVE");
    expect(edited.total_amount).toBe(576.02);
    expect(validateInvoice({ ...edited, total_amount: 576.021 }, seedLedger, today).status).toBe("NEEDS_REVIEW");
  });

  it("flags future dates, early due dates, missing required fields, high value and medium confidence", () => {
    const result = validateInvoice({
      ...clean.invoice, invoice_date: "2026-04-01", invoice_number: null, total_amount: 10000,
      evidence: { ...clean.invoice.evidence, vendor_name: { confidence: "medium", reason: "Blurred header" } },
    }, seedLedger, today);
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(findings(result).map(check => check.title)).toEqual(expect.arrayContaining([
      "Invoice number", "Date sanity", "Supervisor threshold", "Supplier name confidence",
    ]));
    const early = validateInvoice({ ...clean.invoice, due_date: "2026-02-11" }, seedLedger, today);
    expect(findings(early)).toContainEqual(expect.objectContaining({ detail: "Due date precedes the invoice date." }));
  });

  it("rejects invalid calendar dates and provides review flags for incomplete calculations", () => {
    const result = validateInvoice({ ...clean.invoice, invoice_date: "2026-02-30", total_amount: null, line_items: [] }, seedLedger, today);
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(findings(result).map(check => check.title)).toEqual(expect.arrayContaining([
      "Grand total", "Line-item reconciliation", "Date sanity",
    ]));
  });

  it("matches against flagged records as well as approvals", () => {
    const flagged = seedLedger.find(record => record.status === "FLAGGED")!;
    expect(validateInvoice(flagged.invoice, seedLedger, today).status).toBe("BLOCKED");
  });

  it("accepts clerk verification for confidence only and preserves all other checks", () => {
    const draft = {
      ...clean.invoice,
      evidence: { ...clean.invoice.evidence, vendor_name: { confidence: "medium" as const, reason: "OCR" } },
    };
    expect(validateInvoice(draft, seedLedger, today).status).toBe("NEEDS_REVIEW");
    expect(validateInvoice(draft, seedLedger, today, true).status).toBe("SAFE_TO_APPROVE");
    expect(validateInvoice({ ...draft, total_amount: 590 }, seedLedger, today, true).status).toBe("NEEDS_REVIEW");
    expect(validateInvoice(duplicate.invoice, seedLedger, today, true).status).toBe("BLOCKED");
  });
});

