const mimeTypes: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
};

export const maxFileSize = 10 * 1024 * 1024;
export const acceptedFiles = ".pdf,.png,.jpg,.jpeg,.webp";

export function expectedMime(name: string): string | undefined {
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return Object.hasOwn(mimeTypes, extension) ? mimeTypes[extension] : undefined;
}

export function fileIssue(file: File) {
  if (!file.name.includes(".") || !expectedMime(file.name)) return "Choose a PDF, PNG, JPG, JPEG or WebP invoice.";
  if (file.size === 0) return "The selected file is empty.";
  if (file.size > maxFileSize) return "The invoice is larger than 10 MB.";
  return null;
}

export function detectedMime(bytes: Uint8Array) {
  const starts = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  if (starts(37, 80, 68, 70, 45)) return "application/pdf";
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return "image/png";
  if (starts(255, 216, 255)) return "image/jpeg";
  if (starts(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}
