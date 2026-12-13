import { describe, expect, it } from "vitest";
import { parseOcrInvoice } from "./ocr-invoice";
import { validateInvoice } from "./validator";

describe("on-device invoice layout parsing", () => {
  it("reads alternate header and total labels with populated supplier values", () => {
    const invoice = parseOcrInvoice(`
TAX INVOICE
Supplier: Borough Mechanical Ltd
Supplier address: 81 Furnace Way, Westbridge WB9 1BK
Document ref: BM-7Q19
Purchase order: PO-44121
Date of issue: 4 March 2026
Payment due: 3 April 2026
Currency: GBP
Bill to: Westbridge City Council
Item     Quantity     Price     Line total
Pump overhaul     2     520.00     1,040.00
Net total     1,040.00
VAT (20%)     208.00
Amount payable     GBP 1,248.00`);

    expect(invoice).toMatchObject({
      vendor_name: "Borough Mechanical Ltd",
      vendor_address: "81 Furnace Way, Westbridge WB9 1BK",
      invoice_number: "BM-7Q19", po_number: "PO-44121",
      invoice_date: "2026-03-04", due_date: "2026-04-03",
      currency: "GBP", subtotal: 1040, tax_amount: 208, total_amount: 1248,
      line_items: [{ description: "Pump overhaul", quantity: 2, unit_price: 520, line_total: 1040 }],
    });
  });

  it("keeps absent unit prices and quantities empty on service-only invoices", () => {
    const invoice = parseOcrInvoice(`
North Bank Surveying Ltd
14 Flood Lane, Westbridge WB1 7HG
INVOICE NB-1883
Issued: 2026-03-15
Due: 2026-04-14
PO: PO-8830
Service description       Amount
Boundary condition survey       £460.00
Report and plan       £140.00
Subtotal       £600.00
VAT       £120.00
Total incl. VAT       £720.00
`);
    expect(invoice).toMatchObject({
      vendor_name: "North Bank Surveying Ltd", invoice_number: "NB-1883", po_number: "PO-8830",
      currency: "GBP", subtotal: 600, tax_amount: 120, total_amount: 720,
      line_items: [
        { description: "Boundary condition survey", quantity: null, unit_price: null, line_total: 460 },
        { description: "Report and plan", quantity: null, unit_price: null, line_total: 140 },
      ],
    });
  });

  it("preserves printed accounting negatives and prioritises grand total over balance due", () => {
    const invoice = parseOcrInvoice(`
Town Hall Security Ltd
Invoice number: THS-4048
Description      Qty       Unit price     Amount
Keypad service      2       205.00      410.00
Credit for overcharge      1       (65.00)      (65.00)
Net amount      345.00
Tax total      69.00
Invoice total      414.00 GBP
Balance due      114.00 GBP
`);
    expect(invoice).toMatchObject({ subtotal: 345, tax_amount: 69, total_amount: 414, currency: "GBP" });
    expect(invoice.line_items[1]).toMatchObject({ unit_price: -65, line_total: -65 });
  });

  it("keeps a recipient and a bare dollar sign from becoming supplier and currency defaults", () => {
    const invoice = parseOcrInvoice(`
INVOICE
Bill to: Westbridge City Council
Invoice # O91
Total due $20.00
`);
    expect(invoice).toMatchObject({
      vendor_name: null, invoice_number: "O91", currency: null, total_amount: 20,
      po_number: null, subtotal: null, tax_amount: null,
    });
  });

  it("keeps an empty PO blank when the label is followed by another field", () => {
    const invoice = parseOcrInvoice(`
Harbour Electrical Services
Invoice number: HE-00832
PO number:      Invoice date: 11/02/2026
Total due: GBP 920.00
`);
    expect(invoice).toMatchObject({ po_number: null, invoice_date: "2026-02-11", total_amount: 920 });
  });

  it("separates a clean text PDF verdict from a maths error and a scan draft", () => {
    const source = `
Civic Supplier Ltd
Invoice number: CS-20
PO number: PO-20
Invoice date: 01/03/2026
Currency: GBP
Description    Qty   Unit price    Amount
Street inspection    2    30.00    60.00
Subtotal   60.00
VAT   12.00
Total due  72.00
`;
    const clean = parseOcrInvoice(source, "pdf-text");
    const wrong = parseOcrInvoice(source.replace("30.00    60.00", "30.00    64.00"), "pdf-text");
    const scan = parseOcrInvoice(source);
    const date = new Date(2026, 11, 14);
    expect(validateInvoice(clean, [], date).status).toBe("SAFE_TO_APPROVE");
    expect(validateInvoice(wrong, [], date).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "Line 1 calculation", result: "review" }),
    ]));
    expect(validateInvoice(wrong, [], date).status).toBe("NEEDS_REVIEW");
    expect(validateInvoice(scan, [], date).status).toBe("NEEDS_REVIEW");
    expect(validateInvoice(clean, [{ invoice: clean }], date).status).toBe("BLOCKED");
  });
});
