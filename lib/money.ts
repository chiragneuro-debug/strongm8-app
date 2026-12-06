// "₹1,500", "CA$24", "£14" from an amount in paise / cents.
export function fmtMoney(minor: number, currency: string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);
}

export function fmtDay(date: string | null) {
  if (!date) return "–";
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(date + "T12:00:00Z"));
}

export const METHOD: Record<string, string> = { upi: "UPI Autopay", card: "Card", emandate: "Bank mandate", nach: "Bank mandate", upi_manual: "UPI (manual)" };
