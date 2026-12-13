# The Invoice That Almost Got Paid: Ishwari Pramod Nagapure

## The problem, in my words

A supplier invoice can look ready to pay even when the same bill is already in the ledger or its printed amounts do not add up. I built a review desk that shows the invoice beside the extracted values and gives the clerk a decision backed by visible checks.

## Questions I asked (and the answers), and questions I'd still ask

The brief answered how to identify exact and near duplicates, the 0.02 reconciliation tolerance, and the 10,000 supervisor threshold. I would ask the council for its ERP import schema, supplier identifiers, rules for invoice references reused across fiscal years, VAT conventions, and the approved policy for processing and retaining invoice data. The [questions and assumptions](QUESTIONS_AND_ASSUMPTIONS.md) record the open decisions.

## Assumptions I made

A missing PO needs review. The duplicate search includes approved and flagged ledger records. The near-match check compares the printed numeric total across same-name records as specified. The approval threshold is applied in the printed currency without exchange-rate conversion. Clerk edits keep the original extraction confidence visible. All suppliers and samples in the demo are fictional.

## What I built and how to run it

[Open the deployed app](https://invoice-validation-app.vercel.app).

From this folder with Node.js 22 or later:

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Choose **Browse files** and upload [the clean test PDF](test-invoices/01-clean.pdf) or any supported invoice. With no API key, the app reads usable PDF text directly and runs Tesseract in the browser on images or scanned PDF pages. It maps text into draft fields and shows the supplier, invoice number, and total beside the verdict. Browser drafts begin as **Needs Human Review** until the clerk compares the transcription with the source. Edits clear that confirmation, and any other validation flags still apply.

The three one-click samples open a rendered source with prepared extraction values. They exercise the same review, validator, exports, and ledger. Use **Reset Demo Ledger** to restore the original test conditions.

Gemini is optional. Copy `.env.example` to `.env.local`, set `GEMINI_API_KEY`, and restart Next.js to enable it. The server sends the original invoice to the requested `gemini-2.5-flash` endpoint, which Google now routes to Gemini 3.5 Flash-Lite. The browser reader takes over when Gemini cannot complete the upload. [Gemini model deprecations](https://ai.google.dev/gemini-api/docs/deprecations)

To deploy, import the repository into Vercel as a Next.js project and deploy. The browser reader needs no hosting secret. With Gemini enabled, Vercel's default 4.5 MB function request-body limit may send larger uploads to the browser reader. The app accepts files up to 10 MB, and on-device PDF reading is limited to 12 pages. [Vercel function payload limits](https://vercel.com/docs/errors/function_payload_too_large)

`lib/validator.ts` checks after each edit and again against the latest saved ledger when approving. Clerk confirmation resolves on-device transcription confidence. Duplicate, arithmetic, date, and policy checks still apply. The ledger records the confirmation, decisions, and override reasons. JSON and CSV export the reviewed values. Browser storage scopes the ledger to one site and browser profile.

On-device reading targets English invoices with common UK date and amount formats. Unusual labels, faint scans, or unusual line-item tables can leave fields blank or produce wrong characters. The clerk can correct them beside the source. Uploads stay on the device when Gemini is disabled.

## How I checked it works

Run `npm test` for the validator suite, `npm run build` for the production build, and `npm run typecheck` for a standalone TypeScript check. Use the clean sample to approve, the duplicate sample to test the mandatory override, and the messy sample to observe review flags change as printed amounts and the PO are edited. [Verification log](VERIFICATION_LOG.md)

I tested eleven synthetic uploads through the browser reader, including an image-only PDF, a low-contrast scan, a blank scan, service-only lines, and a negative credit. I uploaded different documents in one session and compared their exported JSON against the source. Reopening the first document restored its original values after I edited the previous draft. The [verification log](VERIFICATION_LOG.md) records extraction errors, fixes, and the resulting decisions. I also checked the sample workflow on desktop and at 390 pixels wide, including overrides, supervisor flags, both exports, ledger persistence, and reset. Direct Gemini extraction still needs a configured key for a successful test.

## How I used AI tools

I used Codex to implement and verify the application and prepare the fictional invoices. At runtime, Tesseract's local text recognition model or the configured Gemini model transcribes the invoice. TypeScript rules determine the verdict, and the clerk makes the approval decision.

## What I'd do next with more time

Before connecting real payments, confirm the council's data-processing terms, add authentication and role-based approvals, move the ledger to a shared database with transactional duplicate protection, add extraction quotas, and implement the council's ERP format and retention policy. Check live extraction against a labelled set of redacted council invoices using the verification log.

## Demo: [3–5 minute walkthrough](demo.mp4)

