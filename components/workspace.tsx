"use client";

import {
  BookOpen, Check, ChevronRight, CircleAlert, FilePlus2, FileText, Landmark, LoaderCircle, Menu, X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sampleFile, samples, seedLedger } from "@/lib/demo";
import { exportInvoice } from "@/lib/export";
import { decisionLabels, invoiceSchema, type Invoice, type LedgerEntry } from "@/lib/invoice";
import { ledgerKey, readLedger, updateLedger } from "@/lib/ledger";
import { expectedMime, fileIssue } from "@/lib/upload";
import { validateInvoice } from "@/lib/validator";
import { Intake } from "./intake";
import { LedgerView } from "./ledger-view";
import { Review, type Source } from "./review";

class OverrideRequired extends Error {}

export function Workspace({ geminiAvailable }: { geminiAvailable: boolean }) {
  const [tab, setTab] = useState<"review" | "ledger">("review");
  const [mobileNav, setMobileNav] = useState(false);
  const [ledger, setLedger] = useState(seedLedger);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [transcriptionVerified, setTranscriptionVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [readingMessage, setReadingMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [modal, setModal] = useState<"override" | "flag" | "reset" | null>(null);
  const [note, setNote] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const busyAction = useRef(false);
  const validation = invoice ? validateInvoice(invoice, ledger, new Date(), transcriptionVerified) : null;

  useEffect(() => {
    function sync() {
      try {
        setLedger(readLedger());
        setStorageError(false);
      } catch {
        setStorageError(true);
      }
      setStorageReady(true);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === ledgerKey || event.key === null) sync();
    }
    sync();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const sourceUrl = source?.url;
  useEffect(() => {
    return () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl); };
  }, [sourceUrl]);

  useEffect(() => {
    if (modal && !dialog.current?.open) dialog.current?.showModal();
    if (!modal && dialog.current?.open) dialog.current.close();
  }, [modal]);

  function navigate(next: typeof tab) {
    setTab(next);
    setMobileNav(false);
    setError("");
    setMessage("");
    window.scrollTo(0, 0);
  }

  function clearReview() {
    request.current?.abort();
    request.current = null;
    setInvoice(null);
    setTranscriptionVerified(false);
    setSource(null);
    setLoading(false);
    setError("");
    setMessage("");
    window.scrollTo(0, 0);
  }

  function useSample(sample: (typeof samples)[number]) {
    clearReview();
    const file = sampleFile(sample);
    setSource({ name: file.name, url: URL.createObjectURL(file), kind: "image", reader: "sample" });
    setInvoice(sample.invoice);
  }

  async function upload(file: File) {
    clearReview();
    const issue = fileIssue(file);
    if (issue) { setError(issue); return; }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setReadingMessage(geminiAvailable ? "Sending the invoice to Gemini" : "Preparing the on-device reader");
    const mime = expectedMime(file.name);
    const preview: Source = {
      name: file.name, url: URL.createObjectURL(new Blob([file], { type: mime })),
      kind: mime === "application/pdf" ? "pdf" : "image", reader: geminiAvailable ? "gemini" : "device",
    };
    setSource(preview);
    try {
      if (geminiAvailable) {
        const form = new FormData();
        form.set("file", file);
        const response = await fetch("/api/extract", { method: "POST", body: form, signal: controller.signal }).catch(cause => {
          if (controller.signal.aborted) throw cause;
          return null;
        });
        if (response?.ok) {
          const result = await response.json();
          const extracted = invoiceSchema.parse(result?.invoice);
          if (!controller.signal.aborted) setInvoice(extracted);
          return;
        }
        if (response && [400, 415].includes(response.status)) {
          const result = await response.json().catch(() => null);
          throw new Error(result?.error || "Check the invoice and upload it again.");
        }
        if (!controller.signal.aborted) setMessage("Gemini could not complete this upload. Reading it on your device.");
      }
      const { extractOnDevice } = await import("@/lib/ocr");
      const extracted = await extractOnDevice(file, controller.signal, text => {
        if (!controller.signal.aborted) setReadingMessage(text);
      });
      if (!controller.signal.aborted) {
        setSource({ ...preview, reader: extracted.reader });
        setInvoice(extracted.invoice);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setSource(null);
        setError(cause instanceof Error && cause.name !== "ZodError" ? cause.message : "Extraction returned unreadable data. Please try again.");
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  function openModal(next: typeof modal) {
    setNote("");
    setModal(next);
  }

  async function save(status: LedgerEntry["status"], reason = "") {
    if (!invoice || busyAction.current || storageError || !storageReady) return;
    busyAction.current = true;
    setSaving(true);
    setError("");
    try {
      const next = await updateLedger(current => {
        const result = validateInvoice(invoice, current, new Date(), transcriptionVerified);
        if (status === "APPROVED" && result.status !== "SAFE_TO_APPROVE" && !reason.trim()) {
          throw new OverrideRequired();
        }
        const auditNote = [reason.trim(), transcriptionVerified ? "Clerk verified the transcribed fields against the source." : ""].filter(Boolean).join(" ");
        return [{
          id: crypto.randomUUID(), invoice, status, decision: result.status,
          timestamp: new Date().toISOString(), note: auditNote || null,
        }, ...current];
      });
      setLedger(next);
      setModal(null);
      clearReview();
      navigate("ledger");
      setMessage(status === "APPROVED" ? "Invoice approved and saved to the ledger." : "Invoice flagged and saved to the ledger.");
    } catch (cause) {
      if (cause instanceof OverrideRequired) {
        try { setLedger(readLedger()); } catch { setStorageError(true); }
        openModal("override");
      } else {
        setError("The invoice could not be saved to this browser. Check storage settings and try again.");
      }
    } finally {
      busyAction.current = false;
      setSaving(false);
    }
  }

  async function reset() {
    if (busyAction.current) return;
    busyAction.current = true;
    setSaving(true);
    try {
      const replace = () => localStorage.setItem(ledgerKey, JSON.stringify(seedLedger));
      if (navigator.locks) await navigator.locks.request(ledgerKey, replace);
      else replace();
      setLedger(seedLedger);
      setStorageError(false);
      setModal(null);
      setError("");
      setMessage("Demo ledger reset to its three sample records.");
    } catch {
      setError("The demo ledger could not be reset. Check browser storage settings.");
    } finally {
      busyAction.current = false;
      setSaving(false);
    }
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "mobile-open" : ""}`}>
      <div className="brand">
        <span className="brand-icon"><Landmark size={22} strokeWidth={1.8} /></span>
        <div><strong>Council Payables</strong><small>Finance Operations</small></div>
      </div>
      <nav aria-label="Workspace">
        <p className="nav-label">WORKSPACE</p>
        <button className={`nav-item ${tab === "review" ? "active" : ""}`} aria-current={tab === "review" ? "page" : undefined} onClick={() => navigate("review")}>
          <FilePlus2 size={18} /> Invoice Review
        </button>
        <button className={`nav-item ${tab === "ledger" ? "active" : ""}`} aria-current={tab === "ledger" ? "page" : undefined} onClick={() => navigate("ledger")}>
          <BookOpen size={18} /> Processed Ledger <span className="nav-count">{ledger.length}</span>
        </button>
      </nav>
      <div className="sidebar-foot"><span className="city-avatar">W</span><div><strong>Westbridge City Council</strong><small>Accounts Payable</small></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <button className="icon-button menu-button" aria-label="Toggle workspace navigation" aria-expanded={mobileNav} onClick={() => setMobileNav(!mobileNav)}><Menu size={21} /></button>
        <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={15} /><strong>{tab === "review" ? "Invoice Review" : "Processed Ledger"}</strong></div>
        <span className="environment"><i /> Demo workspace</span>
      </header>
      <main className="main-content">
        {storageError && <div className="notice bad" role="alert"><CircleAlert size={18} /> Browser ledger data is unavailable. Reset the demo ledger to restore access.</div>}
        {error && <div className="notice bad" role="alert"><CircleAlert size={18} /><span>{error}</span><button className="icon-button" aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}
      {message && <div className={`notice ${message.startsWith("Gemini") ? "neutral" : "good"}`} role="status"><Check size={18} /><span>{message}</span><button className="icon-button" aria-label="Dismiss message" onClick={() => setMessage("")}><X size={16} /></button></div>}
        {tab === "ledger" ? <LedgerView entries={ledger} onReset={() => openModal("reset")} disabled={saving || !storageReady} />
          : loading ? <section className="panel loading-panel" aria-labelledby="loading-title">
            <span className="drop-icon"><LoaderCircle size={27} className="spinner" /></span>
            <h1 id="loading-title">Extracting invoice details</h1>
            <p><FileText size={15} /> {source?.name}</p>
            <p role="status">{readingMessage}</p>
            <button className="button" onClick={clearReview}>Cancel</button>
          </section>
          : invoice && source && validation ? <Review invoice={invoice} source={source} validation={validation}
            busy={saving || !storageReady || storageError} verified={transcriptionVerified}
            onVerify={setTranscriptionVerified} onChange={updated => { setInvoice(updated); setTranscriptionVerified(false); }} onBack={clearReview}
            onApprove={() => validation.status === "SAFE_TO_APPROVE" ? void save("APPROVED") : openModal("override")}
            onFlag={() => openModal("flag")} onExport={format => exportInvoice(invoice, format)} />
          : <Intake onFile={upload} onSample={useSample} geminiAvailable={geminiAvailable} />}
      </main>
    </div>
    <dialog ref={dialog} className="dialog" aria-labelledby="dialog-title" onCancel={event => {
      event.preventDefault();
      if (!saving) setModal(null);
    }}>
      <form onSubmit={event => {
        event.preventDefault();
        if (modal === "reset") void reset();
        if (modal === "flag") void save("FLAGGED", note);
        if (modal === "override" && note.trim()) void save("APPROVED", note);
      }}>
        <div className="dialog-head"><h2 id="dialog-title">{modal === "reset" ? "Reset demo ledger?" : modal === "override" ? "Override validation?" : "Flag for supervisor"}</h2>
          <button type="button" className="icon-button" disabled={saving} aria-label="Close dialog" onClick={() => setModal(null)}><X size={20} /></button>
        </div>
        <p>{modal === "reset" ? "This removes decisions made in this browser and restores the three demo records."
          : modal === "override" ? `Current verdict: ${validation ? decisionLabels[validation.status] : "Review required"}. Enter a reason to approve anyway.`
          : "Save this invoice as flagged with an optional note for the reviewer."}</p>
        {modal !== "reset" && <label className="form-field">
          <span className="field-label">{modal === "override" ? "Override Reason" : "Supervisor note (optional)"}</span>
          <textarea className="field-input" rows={4} required={modal === "override"} maxLength={1500} value={note}
            onChange={event => setNote(event.target.value)} />
        </label>}
        {error && <p role="alert" className="dialog-error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" disabled={saving} onClick={() => setModal(null)}>Cancel</button>
          <button className={`button ${modal === "reset" ? "danger" : "primary"}`} disabled={saving || (modal === "override" && !note.trim())}>
            {modal === "reset" ? "Reset ledger" : modal === "override" ? "Override and approve" : "Save as flagged"}
          </button>
        </div>
      </form>
    </dialog>
  </div>;
}
