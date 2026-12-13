"use client";

import { ArrowRight, CircleAlert, CircleCheck, ClipboardCheck, CloudUpload, Copy, FileSearch, FlaskConical, LockKeyhole, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { samples } from "@/lib/demo";
import { acceptedFiles } from "@/lib/upload";

const steps = [
  { icon: CloudUpload, title: "Upload a source document", detail: "Add a PDF or a scan of a supplier invoice." },
  { icon: FileSearch, title: "Verify the extracted details", detail: "Compare each value with the original document." },
  { icon: ClipboardCheck, title: "Approve or flag", detail: "Check the verdict and record your decision." },
];

export function Intake({ onFile, onSample, geminiAvailable }: {
  onFile: (file: File) => void;
  onSample: (sample: (typeof samples)[number]) => void;
  geminiAvailable: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const SampleIcons = [CircleCheck, Copy, CircleAlert];

  return <>
    <section className="hero" aria-labelledby="page-title">
      <div className="hero-copy">
        <div className="hero-kicker"><ShieldCheck size={16} /> ACCOUNTS PAYABLE</div>
        <h1 id="page-title">Invoice review workspace</h1>
        <p>Verify supplier invoices, reconcile totals, and catch duplicate payments before approval.</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-orbit orbit-three" />
        <div className="hero-paper"><span /><span /><span /><span /></div>
        <div className="hero-shield"><ShieldCheck size={44} strokeWidth={1.45} /></div>
      </div>
    </section>

    <div className="intake-grid">
      <section className="panel intake-panel" aria-labelledby="upload-title">
        <div className="panel-heading">
          <h2 id="upload-title">Upload an invoice</h2>
          <p>Choose the original invoice or a clear scan.</p>
        </div>
        <div className={`drop-zone ${dragging ? "dragging" : ""}`}
          onDragOver={event => { event.preventDefault(); setDragging(true); }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
          onDrop={event => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) onFile(file);
          }}>
          <div className="drop-icon"><CloudUpload size={27} strokeWidth={1.7} /></div>
          <strong>Drag and drop your invoice here</strong>
          <p>PDF, PNG, JPG, JPEG or WebP · Up to 10 MB</p>
          <button className="button primary" onClick={() => input.current?.click()}>Browse files</button>
          <input ref={input} type="file" accept={acceptedFiles} hidden onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onFile(file);
          }} />
        </div>
      </section>
      <aside className="panel how-panel" aria-labelledby="how-title">
        <div className="panel-heading"><h2 id="how-title">How it works</h2></div>
        <ol className="steps">
          {steps.map(({ icon: Icon, title, detail }) => <li key={title}>
            <div className="step-icon"><Icon size={17} strokeWidth={1.8} /></div>
            <div><strong>{title}</strong><p>{detail}</p></div>
          </li>)}
        </ol>
        <div className="local-note"><LockKeyhole size={14} /> {geminiAvailable
          ? "Gemini reads uploads. The ledger stays in this browser."
          : "Uploads are read on this device. No API key needed."}</div>
      </aside>
    </div>

    <section className="sample-section" aria-labelledby="samples-title">
      <div className="sample-heading">
        <div className="sample-heading-icon"><FlaskConical size={19} /></div>
        <div><h2 id="samples-title">Load Sample Invoice</h2><p>Try the workflow with a built-in example.</p></div>
      </div>
      <div className="sample-grid">
        {samples.map((sample, index) => {
          const Icon = SampleIcons[index];
          return <button className="sample-card" key={sample.id} onClick={() => onSample(sample)}>
            <span className={`sample-icon ${sample.tone}`}><Icon size={20} strokeWidth={1.9} /></span>
            <span className="sample-text"><strong>{sample.title}</strong><small>{sample.description}</small></span>
            <ArrowRight className="sample-arrow" size={17} />
          </button>;
        })}
      </div>
    </section>
  </>;
}
