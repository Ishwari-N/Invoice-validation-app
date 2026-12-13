# The Invoice That Almost Got Paid: Ishwari Pramod Nagapure

## The problem, in my words

Accounts payable staff should be able to see where each extracted value came from and why an invoice needs attention. Retyping invoices takes time, and a familiar-looking invoice can still be a duplicate or contain incorrect arithmetic. I built a review screen that shows the source beside the extracted fields and gives the clerk a verdict with specific reasons.

## Questions I asked (and the answers), and questions I'd still ask

The challenge brief specified the duplicate rules, a 0.02 reconciliation tolerance, and a supervisor threshold of 10,000. I used those rules for the demo. I would ask the council which supplier identifier the payment system trusts, when invoice numbers can be reused, and which export format the finance team needs. I would also confirm VAT and rounding rules, who can override a block, and the policy for processing and retaining invoice data. [Questions and Assumptions](QUESTIONS_AND_ASSUMPTIONS.md)

## Assumptions I made

- A missing purchase order needs review. The approval threshold uses the printed currency without conversion.
- Exact duplicate checks compare the normalized supplier name and invoice number. Near-duplicate checks compare the supplier, total, and invoice dates within three days. Both approved and flagged invoices are included in the browser ledger.
- The test invoices and seeded ledger entries are fictional. The browser reader targets English invoices with common UK date and amount formats.

## What I built and how to run it

**Try the [live app](https://invoice-validation-app.vercel.app).** Upload the [clean PDF](test-invoices/01-clean.pdf), the [PDF with a calculation error](test-invoices/12-digital-math-error.pdf), or the [PNG that matches the seeded ledger](test-invoices/02-exact-duplicate.png) to see the three verdicts.

To run locally, use Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and choose **Browse files**. The app accepts PDF, PNG, JPEG, and WebP files up to 10 MB. On-device PDF reading is limited to 12 pages.

By default, selectable PDF text is read directly and scans use Tesseract in the browser. The uploaded file stays on the device. Clean text PDFs can pass once the checks clear. OCR drafts require the clerk to confirm the transcription. Edits rerun the checks, and approval is a separate action. The clerk can also flag an invoice or export the reviewed values as JSON or CSV.

The decision rules in `lib/validator.ts` check duplicate references, nearby dates and matching totals, arithmetic, required fields, and supervisor sign-off. The ledger is stored in one browser profile, so duplicate checks cover its saved records. Faint scans and unfamiliar layouts can leave fields incomplete or misread characters. The clerk can correct these beside the source.

To enable optional Gemini extraction, copy `.env.example` to `.env.local`, set `GEMINI_API_KEY`, and restart Next.js. That mode sends the uploaded document to Gemini and falls back to the browser reader if extraction fails. For hosted use, import this repository as a Next.js project in Vercel. The default browser workflow needs no deployment secret.

## How I checked it works

I ran the production build and all 20 unit tests. I also tested 12 fictional invoices and compared their extracted fields, totals, and verdicts with the source. On the live site, a clean PDF passed, a £20 line error triggered review, and re-uploading a saved invoice triggered a duplicate block. The log includes errors I reproduced and what I changed, including an OCR mix-up between the letter O and zero and a faint scan that still needed a line entered by hand. [Verification log](VERIFICATION_LOG.md)

I checked JSON and CSV exports, live edits, override notes, supervisor flags, ledger persistence, reset, and the mobile layout. Successful Gemini extraction still needs verification with a configured key.

```sh
npm test
npm run typecheck
npm run build
```

## How I used AI tools

I used Codex to help implement, test, and document the app and prepare fictional invoices. At runtime, Tesseract reads scanned text and Gemini is an optional extraction mode. TypeScript rules evaluate the extracted values, and the clerk records the approval decision.

## What I'd do next with more time

I would test a representative set of redacted council invoices, agree on acceptable extraction errors, and add the council's actual ERP export format. Before connecting payments, I would move the ledger to a shared database with transactional duplicate checks, add sign-in and approval roles, and implement the council's retention policy.

## Demo: [Watch the demo video](https://drive.google.com/file/d/1xVLSDH_yv1d-a5EsfrpkRoOuaK9CGNpg/view?usp=sharing)

[Silent project overview (3:59)](overview.mp4). The overview shows an earlier PDF confirmation flow.
