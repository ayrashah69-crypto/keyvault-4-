export const inr = (paise: number | null | undefined) =>
  paise == null ? "—" : `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Parse a rupee string into integer paise (no floating point stored). */
export function toPaise(rupees: string): number {
  const m = rupees.trim().match(/^(\d{1,9})(?:\.(\d{1,2}))?$/);
  if (!m) throw new Error("Enter a valid amount");
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}
