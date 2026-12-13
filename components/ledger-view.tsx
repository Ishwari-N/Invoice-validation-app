import { BookOpen, Flag, RotateCcw, ShieldCheck } from "lucide-react";
import { amount, decisionLabels, type LedgerEntry } from "@/lib/invoice";

const timestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function LedgerView({ entries, onReset, disabled }: {
  entries: LedgerEntry[]; onReset: () => void; disabled: boolean;
}) {
  const approved = entries.filter(entry => entry.status === "APPROVED").length;
  const stats = [
    { label: "Total records", value: entries.length, icon: BookOpen, tone: "neutral" },
    { label: "Approved", value: approved, icon: ShieldCheck, tone: "good" },
    { label: "Flagged", value: entries.length - approved, icon: Flag, tone: "warn" },
  ];
  return <>
    <div className="page-heading">
      <div><h1>Processed invoices ledger</h1><p>Review recorded decisions, supervisor flags, and override notes.</p></div>
      <button className="button" disabled={disabled} onClick={onReset}><RotateCcw size={16} /> Reset Demo Ledger</button>
    </div>
    <div className="ledger-stats">{stats.map(({ label, value, icon: Icon, tone }) =>
      <div className="panel stat-card" key={label}><span className={`sample-icon ${tone}`}><Icon size={20} /></span>
        <div><p>{label}</p><strong>{value}</strong></div></div>)}</div>
    <section className="panel ledger-panel" aria-labelledby="ledger-title">
      <div className="panel-heading"><h2 id="ledger-title">Invoice records</h2><p>Decisions saved in this browser. Timestamps are shown in UTC.</p></div>
      <div className="table-scroll">
        <table className="ledger-table">
          <thead><tr>{["Invoice / supplier", "Total", "Status", "Recorded (UTC)", "Audit note"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>
            {[...entries].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).map(entry => <tr key={entry.id}>
              <td><strong>{entry.invoice.invoice_number || "Unnumbered invoice"}</strong><small>{entry.invoice.vendor_name || "Unknown supplier"}</small></td>
              <td className="nowrap">{amount(entry.invoice.total_amount, entry.invoice.currency)}</td>
              <td><span className={`badge ${entry.status === "APPROVED" ? "good" : "warn"}`}>{entry.status === "APPROVED" ? "Approved" : "Flagged"}</span></td>
              <td className="nowrap">{timestamp.format(new Date(entry.timestamp))}</td>
              <td className="audit-note">
                {entry.note || "—"}
                {entry.status === "APPROVED" && entry.decision !== "SAFE_TO_APPROVE" && <small>Override · {decisionLabels[entry.decision]}</small>}
              </td>
            </tr>)}
            {!entries.length && <tr><td colSpan={5}>No invoices recorded.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  </>;
}
