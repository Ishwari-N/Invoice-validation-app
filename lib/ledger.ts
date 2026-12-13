import { z } from "zod";
import { ledgerEntrySchema, type LedgerEntry } from "./invoice";
import { seedLedger } from "./demo";

export const ledgerKey = "council-invoices-v1";
const schema = z.array(ledgerEntrySchema);

export function readLedger(): LedgerEntry[] {
  const saved = localStorage.getItem(ledgerKey);
  return saved === null ? seedLedger : schema.parse(JSON.parse(saved));
}

export function updateLedger(update: (current: LedgerEntry[]) => LedgerEntry[]) {
  const write = () => {
    const entries = update(readLedger());
    localStorage.setItem(ledgerKey, JSON.stringify(entries));
    return entries;
  };
  return navigator.locks ? navigator.locks.request(ledgerKey, write) : Promise.resolve().then(write);
}
