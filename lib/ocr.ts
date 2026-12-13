import { detectedMime, expectedMime } from "./upload";
import { parseOcrInvoice } from "./ocr-invoice";

const maxPages = 12;
const maxEdge = 2300;
type Reader = Awaited<ReturnType<typeof import("tesseract.js").createWorker>>;

function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not prepare the invoice for reading.");
  return { canvas, context };
}

async function readImage(file: File, readCanvas: (canvas: HTMLCanvasElement) => Promise<string>) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("This image could not be opened. Try a clearer PNG or JPEG.");
  });
  try {
    const scale = Math.min(1.5, maxEdge / Math.max(bitmap.width, bitmap.height));
    const { canvas, context } = newCanvas(bitmap.width * scale, bitmap.height * scale);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await readCanvas(canvas);
  } finally {
    bitmap.close();
  }
}

async function readPdf(
  bytes: Uint8Array, readCanvas: (canvas: HTMLCanvasElement) => Promise<string>,
  signal: AbortSignal, onMessage: (message: string) => void,
) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({
    data: bytes, standardFontDataUrl: "/ocr/standard_fonts/", wasmUrl: "/ocr/pdf-wasm/",
  });
  const abort = () => { void task.destroy().catch(() => undefined); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    const pdf = await task.promise.catch(() => {
      throw new Error("This PDF could not be opened. Try an unlocked PDF or a clear image.");
    });
    if (pdf.numPages > maxPages) throw new Error(`On-device reading supports PDFs up to ${maxPages} pages. Split this invoice into a smaller file.`);
    const pages = [];
    let usedOcr = false;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      signal.throwIfAborted();
      onMessage(`Reading page ${pageNumber} of ${pdf.numPages}`);
      const page = await pdf.getPage(pageNumber);
      try {
        const { items } = await page.getTextContent();
        const glyphs = items.flatMap(item => "str" in item && item.str.trim() ? [{
          text: item.str, x: item.transform[4], y: item.transform[5], width: item.width,
        }] : []);
        const rows: (typeof glyphs)[] = [];
        for (const glyph of glyphs.sort((a, b) => b.y - a.y)) {
          const last = rows.at(-1);
          if (last && Math.abs(last[0].y - glyph.y) <= 2) last.push(glyph);
          else rows.push([glyph]);
        }
        const lines = rows.map(row => {
          const sorted = row.sort((a, b) => a.x - b.x);
          return sorted.map((glyph, index) => {
            const previous = sorted[index - 1];
            const gap = previous ? glyph.x - previous.x - previous.width : 0;
            return (gap > 9 ? "  " : gap > 1 ? " " : "") + glyph.text;
          }).join("");
        });
        const embeddedText = lines.join("\n");
        if (lines.length >= 4 && embeddedText.trim().length >= 80 && /\d/.test(embeddedText)) {
          pages.push(embeddedText);
          continue;
        }
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: maxEdge / Math.max(original.height, original.width) });
        const { canvas } = newCanvas(viewport.width, viewport.height);
        try {
          await page.render({ canvas, viewport }).promise;
          pages.push(await readCanvas(canvas));
          usedOcr = true;
        } finally {
          canvas.width = 0;
        }
      } finally {
        page.cleanup();
      }
    }
    return { text: pages.join("\n"), usedOcr };
  } finally {
    signal.removeEventListener("abort", abort);
    await task.destroy().catch(() => undefined);
  }
}

async function startReader(signal: AbortSignal) {
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  signal.throwIfAborted();
  return new Promise<Reader>((resolve, reject) => {
    function stopWaiting() {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
    let stopped = false;
    function fail(error: unknown) {
      if (stopped) return;
      stopped = true;
      stopWaiting();
      reject(error);
    }
    const unavailable = () => fail(new Error("The on-device reader could not start. Reload the page and try again."));
    const abort = () => fail(new DOMException("Extraction cancelled", "AbortError"));
    const timer = window.setTimeout(unavailable, 60_000);
    signal.addEventListener("abort", abort, { once: true });
    createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", workerBlobURL: false,
      errorHandler: unavailable,
    }).then(async worker => {
      if (stopped) {
        await worker.terminate();
        return;
      }
      try {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
        if (stopped) await worker.terminate();
        else {
          stopped = true;
          stopWaiting();
          resolve(worker);
        }
      } catch {
        unavailable();
        await worker.terminate();
      }
    }, unavailable).catch(unavailable);
  });
}

export async function extractOnDevice(file: File, signal: AbortSignal, onMessage: (message: string) => void) {
  signal.throwIfAborted();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectedMime(bytes);
  if (!mime || mime !== expectedMime(file.name)) throw new Error("The file contents do not match the selected format.");
  onMessage("Reading the invoice on this device");
  let reader: Promise<Reader> | undefined;
  let cancel: (() => void) | undefined;
  const readCanvas = async (canvas: HTMLCanvasElement) => {
    if (!reader) {
      onMessage("Starting the scan reader");
      reader = startReader(signal);
    }
    const worker = await reader;
    signal.throwIfAborted();
    onMessage("Recognising text in the scan");
    return (await worker.recognize(canvas)).data.text;
  };
  try {
    const aborted = new Promise<never>((_, reject) => {
      cancel = () => reject(new DOMException("Extraction cancelled", "AbortError"));
      signal.addEventListener("abort", cancel, { once: true });
    });
    signal.throwIfAborted();
    const read = mime === "application/pdf"
      ? readPdf(bytes, readCanvas, signal, onMessage)
      : readImage(file, readCanvas).then(text => ({ text, usedOcr: true }));
    const { text, usedOcr } = await Promise.race([read, aborted]);
    const readerType = usedOcr ? "device" : "pdf-text";
    const invoice = parseOcrInvoice(text, readerType);
    if (!invoice.invoice_number && invoice.total_amount === null && !invoice.line_items.length) {
      throw new Error("Could not read enough invoice fields. Try an upright, clearer scan with a visible reference and total.");
    }
    return { invoice, reader: readerType } as const;
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    await reader?.then(worker => worker.terminate()).catch(() => undefined);
  }
}
