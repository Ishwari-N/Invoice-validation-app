"use client";

import {
  ArrowLeft, ArrowUpRight, Check, ChevronDown, CircleAlert, CircleCheck, CircleSlash, FileDown,
  FileText, Flag, ListChecks, Minus, Plus, ScanLine, Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { amount, amountFields, decisionLabels, labels, type Confidence, type FieldKey, type Invoice, type LineItem } from "@/lib/invoice";
import type { Validation } from "@/lib/validator";

export type Source = { name: string; url: string; kind: "pdf" | "image"; reader: "sample" | "gemini" | "device" | "pdf-text" };
const readerLabels: Record<Source["reader"], string> = {
  sample: "Sample invoice", gemini: "Read by Gemini", device: "Scan read on this device", "pdf-text": "Read from PDF text",
};

export function Viewer({ source }: { source: Source }) {
  const [zoom, setZoom] = useState(100);
  return <section className="panel viewer" aria-labelledby="source-title">
    <header className="viewer-head">
      <div className="viewer-file"><div className="step-icon"><FileText size={18} /></div><div>
        <h2 id="source-title">Source document</h2><p title={source.name}>{source.name}</p>
      </div></div>
      <a className="icon-button" href={source.url} target="_blank" rel="noreferrer" title="Open source document" aria-label="Open source document"><ArrowUpRight size={17} /></a>
    </header>
    {source.kind === "image" ? <>
      <div className="viewer-toolbar">
        <button className="icon-button" title="Zoom out" aria-label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus size={16} /></button>
        <button className="zoom-value" title="Reset zoom" onClick={() => setZoom(100)}>{zoom}%</button>
        <button className="icon-button" title="Zoom in" aria-label="Zoom in" disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}><Plus size={16} /></button>
      </div>
      <div className="image-scroll">
        {/* A blob URL belongs to this browser session and cannot use server image optimization. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={source.url} alt={`Original invoice: ${source.name}`} style={{ width: `${zoom}%` }} />
      </div>
    </> : <iframe className="pdf-view" src={source.url} title={`Original invoice: ${source.name}`} />}
  </section>;
}

const tones = { BLOCKED: "bad", NEEDS_REVIEW: "warn", SAFE_TO_APPROVE: "good" } as const;
const summaries = {
  BLOCKED: "This invoice matches a record in the ledger.",
  NEEDS_REVIEW: "Check the flagged items against the source document.",
  SAFE_TO_APPROVE: "The invoice passed all required checks.",
};

function DecisionBanner({ validation, invoice, needsTranscriptionCheck }: {
  validation: Validation; invoice: Invoice; needsTranscriptionCheck: boolean;
}) {
  const { status, checks } = validation;
  const flags = checks.filter(check => check.result === "block" || check.result === "review");
  const remaining = checks.filter(check => check.result === "pass" || check.result === "skipped");
  const StatusIcon = status === "SAFE_TO_APPROVE" ? CircleCheck : status === "BLOCKED" ? CircleSlash : CircleAlert;
  return <section className={`panel verdict ${tones[status]}`} aria-labelledby="verdict-title">
    <header className="verdict-head" aria-live="polite">
      <StatusIcon size={25} strokeWidth={1.8} />
      <div><div className="verdict-label">VALIDATION VERDICT</div><h2 id="verdict-title">{decisionLabels[status]}</h2>
        <p>{status === "NEEDS_REVIEW" && needsTranscriptionCheck
          ? "Compare the extracted values with this file and confirm the transcription. Check any other flags below."
          : summaries[status]}</p></div>
    </header>
    <dl className="draft-summary" aria-label="Extracted invoice summary">
      <div><dt>Supplier</dt><dd>{invoice.vendor_name?.trim() || "Unread"}</dd></div>
      <div><dt>Invoice number</dt><dd>{invoice.invoice_number?.trim() || "Unread"}</dd></div>
      <div><dt>Grand total</dt><dd>{invoice.total_amount === null ? "Unread" : amount(invoice.total_amount, invoice.currency)}</dd></div>
    </dl>
    {flags.length > 0 && <ul className="checks flag-checks">{flags.map(check => <li key={check.title}>
      {check.result === "block" ? <CircleSlash size={16} /> : <CircleAlert size={16} />}
      <div><strong>{check.title}</strong><p>{check.detail}</p></div>
    </li>)}</ul>}
    <details className="checks-detail">
      <summary><ListChecks size={16} /> {remaining.filter(check => check.result === "pass").length} checks passed
        {remaining.some(check => check.result === "skipped") ? " · some checks skipped" : ""} <ChevronDown size={16} className="summary-chevron" />
      </summary>
      <ul className="checks">{remaining.map(check => <li key={check.title}>
        {check.result === "pass" ? <CircleCheck size={15} /> : <Minus size={15} />}
        <div><strong>{check.title}{check.result === "skipped" ? " (skipped)" : ""}</strong><p>{check.detail}</p></div>
      </li>)}</ul>
    </details>
  </section>;
}

function Evidence({ evidence }: { evidence: Confidence }) {
  return <span className={`confidence ${evidence.confidence}`}
    title={evidence.reason || "Clearly read on the source document"}
    aria-label={`AI confidence: ${evidence.confidence}. ${evidence.reason || "Clearly read on the source document."}`}>
    <i />{evidence.confidence}
  </span>;
}

function Field({ name, invoice, children }: { name: FieldKey; invoice: Invoice; children: ReactNode }) {
  return <label className={name === "vendor_address" ? "form-field wide" : "form-field"}>
    <span className="field-label">{labels[name]} <Evidence evidence={invoice.evidence[name]} /></span>{children}
  </label>;
}

const detailFields = ["vendor_name", "invoice_number", "vendor_address", "po_number", "currency", "invoice_date", "due_date"] as const;
const itemColumns = [
  ["description", "Description"], ["quantity", "Qty"], ["unit_price", "Unit price"], ["line_total", "Line total"],
] as const;

export function Review({ source, invoice, validation, busy, verified, onVerify, onChange, onBack, onApprove, onFlag, onExport }: {
  source: Source; invoice: Invoice; validation: Validation; busy: boolean;
  verified: boolean; onVerify: (verified: boolean) => void;
  onChange: (invoice: Invoice) => void; onBack: () => void;
  onApprove: () => void; onFlag: () => void; onExport: (format: "json" | "csv") => void;
}) {
  return <>
    <button className="back-link" onClick={onBack}><ArrowLeft size={16} /> Back to upload</button>
    <div className="page-heading"><div><h1>Review invoice</h1><p>Check the extracted details against the source before recording a decision.</p></div>
      <span className="badge neutral"><ScanLine size={14} /> {readerLabels[source.reader]}</span>
    </div>
    <div className="review-grid">
      <Viewer key={source.url} source={source} />
      <div className="review-controls">
        <DecisionBanner validation={validation} invoice={invoice} needsTranscriptionCheck={source.reader === "device" && !verified} />
        <section className="panel details-panel" aria-labelledby="details-title">
          <div className="panel-heading"><h2 id="details-title">Invoice details</h2><p>Validation updates as you edit. Badges show the original AI confidence.</p></div>
          <div className="form-grid">{detailFields.map(name => <Field key={name} name={name} invoice={invoice}>
            <input className="field-input" type={name.endsWith("_date") ? "date" : "text"} value={invoice[name] ?? ""}
              onChange={event => onChange({ ...invoice, [name]: event.target.value || null })} />
          </Field>)}</div>
          <div className="line-heading">
            <h3>Line items <Evidence evidence={invoice.evidence.line_items} /></h3>
            <button className="button compact" onClick={() => onChange({ ...invoice, line_items: [
              ...invoice.line_items, { description: null, quantity: null, unit_price: null, line_total: null },
            ] })}><Plus size={15} /> Add line</button>
          </div>
          <div className="table-scroll">
            <table className="line-table">
              <thead><tr>{itemColumns.map(([key, label]) => <th key={key} scope="col">{label}</th>)}<th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>{invoice.line_items.map((item, index) => <tr key={index}>
                {itemColumns.map(([key, label]) => <td key={key}>
                  <input className="field-input" aria-label={`Line ${index + 1} ${label.toLowerCase()}`}
                    type={key === "description" ? "text" : "number"} step="any" value={item[key] ?? ""}
                    onChange={event => {
                      const value = key === "description" ? event.target.value || null
                        : Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null;
                      const changed: LineItem = { ...item, [key]: value };
                      onChange({ ...invoice, line_items: invoice.line_items.map((row, position) => position === index ? changed : row) });
                    }} />
                </td>)}
                <td><button className="icon-button" title={`Remove line ${index + 1}`} aria-label={`Remove line ${index + 1}`}
                  onClick={() => onChange({ ...invoice, line_items: invoice.line_items.filter((_, position) => position !== index) })}><Trash2 size={15} /></button></td>
              </tr>)}
              {!invoice.line_items.length && <tr><td colSpan={5} className="empty-line">No line items</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="form-grid totals-grid">{amountFields.map(name => <Field key={name} name={name} invoice={invoice}>
            <input className="field-input" type="number" step="any" value={invoice[name] ?? ""}
              onChange={event => onChange({ ...invoice, [name]: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null })} />
          </Field>)}</div>
        </section>
        <section className="panel action-panel" aria-label="Clerk actions">
          {source.reader === "device" && <label className="mb-3 flex items-start gap-2 text-[13px] font-medium">
            <input type="checkbox" className="mt-0.5 accent-indigo-700" checked={verified}
              onChange={event => onVerify(event.target.checked)} />
            I checked the transcribed fields and line items against the source.
          </label>}
          <div className="action-row">
            <button className="button primary" disabled={busy} onClick={onApprove}><Check size={17} /> Approve &amp; Save to Ledger</button>
            <button className="button" disabled={busy} onClick={onFlag}><Flag size={16} /> Flag for Supervisor</button>
          </div>
          <div className="action-row exports">
            <button className="text-button" onClick={() => onExport("json")}><FileDown size={15} /> Export JSON</button>
            <button className="text-button" onClick={() => onExport("csv")}><FileDown size={15} /> Export CSV</button>
          </div>
        </section>
      </div>
    </div>
  </>;
}
