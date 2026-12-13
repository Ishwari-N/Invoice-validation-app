import { fieldKeys, type Confidence, type Invoice, type LedgerEntry } from "./invoice";

function fixture(values: Partial<Invoice> = {}): Invoice {
  const evidence = Object.fromEntries(fieldKeys.map(key => [key, { confidence: "high", reason: null }])) as Invoice["evidence"];
  return {
    vendor_name: "Civic Printworks Ltd",
    vendor_address: "24 Foundry Lane, Westbridge WB1 4RT",
    invoice_number: "CP-24071", po_number: "PO-006412", invoice_date: "2026-02-12",
    due_date: "2026-03-14", currency: "GBP",
    line_items: [
      { description: "Council meeting agenda packs", quantity: 120, unit_price: 2.5, line_total: 300 },
      { description: "Public consultation leaflets", quantity: 500, unit_price: 0.36, line_total: 180 },
    ],
    subtotal: 480, tax_amount: 96, total_amount: 576, evidence, ...values,
  };
}

const clean = fixture();
const duplicate = fixture({
  vendor_name: "Northgate Grounds Ltd", vendor_address: "17 Alder Road, Westbridge WB2 8AX",
  invoice_number: "NG-2026-014", po_number: "PO-006305", invoice_date: "2026-02-06", due_date: "2026-03-08",
  line_items: [{ description: "Park winter maintenance", quantity: 6, unit_price: 420, line_total: 2520 }],
  subtotal: 2520, tax_amount: 504, total_amount: 3024,
});
const missing: Confidence = { confidence: "low", reason: "Missing on document" };
const messy = fixture({
  vendor_name: "Harbour Electrical Services", vendor_address: "8 Dock Street, Westbridge WB3 2PZ",
  invoice_number: "HE-00832", po_number: null, invoice_date: "2026-02-11", due_date: "2026-03-13",
  line_items: [
    { description: "LED fitting replacement", quantity: 8, unit_price: 85, line_total: 660 },
    { description: "Site call-out", quantity: 1, unit_price: 95, line_total: 95 },
  ],
  subtotal: 755, tax_amount: 151, total_amount: 920,
  evidence: { ...clean.evidence, po_number: missing },
});

export const samples = [
  { id: "clean", title: "Clean invoice", description: "All checks pass. Ready for approval.", invoice: clean, tone: "good" },
  { id: "duplicate", title: "Duplicate invoice", description: "Matches a saved ledger entry.", invoice: duplicate, tone: "bad" },
  { id: "messy", title: "Messy invoice", description: "Missing PO and invoice math errors.", invoice: messy, tone: "warn" },
] as const;

export const seedLedger: LedgerEntry[] = [
  { id: "seed-ng", invoice: duplicate, status: "APPROVED", decision: "SAFE_TO_APPROVE", timestamp: "2026-02-09T10:14:00.000Z", note: null },
  {
    id: "seed-rs", status: "APPROVED", decision: "SAFE_TO_APPROVE", timestamp: "2026-02-10T11:42:00.000Z", note: null,
    invoice: fixture({
      vendor_name: "Riverside Safety Supplies", vendor_address: "6 Mill Road, Westbridge WB4 1LA",
      invoice_number: "RS-18840", po_number: "PO-006350", invoice_date: "2026-02-07", due_date: "2026-03-09",
      line_items: [{ description: "High-visibility jackets", quantity: 60, unit_price: 22, line_total: 1320 }],
      subtotal: 1320, tax_amount: 264, total_amount: 1584,
    }),
  },
  {
    id: "seed-wc", status: "FLAGGED", decision: "NEEDS_REVIEW", timestamp: "2026-02-11T14:05:00.000Z",
    note: "Awaiting supervisor sign-off for a high-value invoice.",
    invoice: fixture({
      vendor_name: "Westmere Civil Engineering", vendor_address: "52 Stone Way, Westbridge WB5 4TX",
      invoice_number: "WC-26112", po_number: "PO-006278", invoice_date: "2026-02-08", due_date: "2026-03-10",
      line_items: [{ description: "High Street drainage repairs", quantity: 1, unit_price: 12750, line_total: 12750 }],
      subtotal: 12750, tax_amount: 2550, total_amount: 15300,
    }),
  },
];

function escapeXml(value: string) {
  return value.replace(/[<>&"']/g, character => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
  })[character] ?? character);
}

export function sampleFile(sample: (typeof samples)[number]) {
  const invoice = sample.invoice;
  const text = (x: number, y: number, value: string | number | null, style = "", align = "start") =>
    `<text x="${x}" y="${y}" text-anchor="${align}" style="${style}">${escapeXml(String(value ?? ""))}</text>`;
  const money = (value: number | null) => value === null ? "" : value.toFixed(2);
  const rows = invoice.line_items.map((line, index) => {
    const y = 393 + index * 43;
    return [text(54, y, line.description), text(401, y, line.quantity, "", "end"),
      text(494, y, money(line.unit_price), "", "end"), text(588, y, money(line.line_total), "", "end"),
      `<path d="M52 ${y + 15}H590" stroke="#dee4ef"/>`].join("");
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 802" width="640" height="802">
    <rect width="640" height="802" fill="white"/>
    <rect x="0" y="0" width="640" height="12" fill="#3839a2"/>
    <g font-family="system-ui,sans-serif" font-size="15" fill="#222942">
    ${text(52, 76, invoice.vendor_name, "font-size:25px;font-weight:750")}
    ${text(52, 104, invoice.vendor_address, "font-size:13px;fill:#59637c")}
    ${text(588, 76, "INVOICE", "font-size:19px;font-weight:750;letter-spacing:2px;fill:#3839a2", "end")}
    <path d="M52 132H588" stroke="#dce1ec"/>
    ${text(52, 181, "BILL TO", "font-size:12px;font-weight:700;letter-spacing:1px;fill:#59637c")}
    ${text(52, 210, "Westbridge City Council", "font-weight:700")}
    ${text(52, 234, "Accounts Payable")}
    ${text(52, 258, "1 Market Square, Westbridge WB1 1AA")}
    ${text(371, 181, "Invoice no.")}
    ${text(588, 181, invoice.invoice_number, "font-weight:700", "end")}
    ${text(371, 207, "PO number")}
    ${text(588, 207, invoice.po_number, "", "end")}
    ${text(371, 233, "Invoice date")}
    ${text(588, 233, invoice.invoice_date, "", "end")}
    ${text(371, 259, "Due date")}
    ${text(588, 259, invoice.due_date, "", "end")}
    <rect x="43" y="321" width="554" height="41" rx="4" fill="#eff0fb"/>
    ${text(54, 347, "Description", "font-weight:700")}
    ${text(401, 347, "Qty", "font-weight:700", "end")}
    ${text(494, 347, "Unit price", "font-weight:700", "end")}
    ${text(588, 347, "Amount", "font-weight:700", "end")}
    ${rows}
    ${text(378, 502, "Subtotal")}
    ${text(588, 502, money(invoice.subtotal), "", "end")}
    ${text(378, 535, "VAT")}
    ${text(588, 535, money(invoice.tax_amount), "", "end")}
    <rect x="362" y="553" width="235" height="43" rx="4" fill="#3839a2"/>
    ${text(378, 580, "Total due", "fill:white;font-weight:700")}
    ${text(588, 580, `${invoice.currency} ${money(invoice.total_amount)}`, "fill:white;font-weight:700", "end")}
    <path d="M52 722H588" stroke="#dce1ec"/>
    ${text(52, 751, "Fictional supplier invoice · Accounts payable demo", "font-size:12px;fill:#59637c")}
    </g></svg>`;
  return new File([svg], `${sample.id}-invoice.svg`, { type: "image/svg+xml" });
}
