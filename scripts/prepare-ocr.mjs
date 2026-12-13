import { copyFile, cp, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const packageRoot = name => dirname(require.resolve(`${name}/package.json`));
const target = "public/ocr";
await mkdir(target, { recursive: true });

const core = packageRoot("tesseract.js-core");
const coreAssets = (await readdir(core)).filter(name => /^tesseract-core(?:-simd)?-lstm\.wasm(?:\.js)?$/.test(name));
const tesseract = packageRoot("tesseract.js");
const pdf = packageRoot("pdfjs-dist");
const language = packageRoot("@tesseract.js-data/eng");

await Promise.all([
  ...coreAssets.map(name => copyFile(join(core, name), join(target, name))),
  copyFile(join(tesseract, "dist", "worker.min.js"), join(target, "worker.min.js")),
  copyFile(join(pdf, "build", "pdf.worker.min.mjs"), join(target, "pdf.worker.min.mjs")),
  cp(join(pdf, "standard_fonts"), join(target, "standard_fonts"), { recursive: true }),
  cp(join(pdf, "wasm"), join(target, "pdf-wasm"), { recursive: true }),
  copyFile(join(language, "4.0.0_best_int", "eng.traineddata.gz"), join(target, "eng.traineddata.gz")),
]);

