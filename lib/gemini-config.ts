export function geminiApiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key !== "your_key_here" ? key : undefined;
}
