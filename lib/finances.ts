// Finances: invoices (made from payments by the database) and expenses.
// Replaces the "2026 Neuroxis Invoices" Google Sheet (2026-12-08).

export const EXPENSE_CATEGORIES = [
  "Software & Subscriptions",
  "Website & Hosting",
  "Taxes",
  "Legal & Compliance",
  "Professional Development",
  "Travel",
  "Office Equipment",
  "Housekeeping",
  "Food & Refreshments",
  "Uncategorised",
];

// The state printed on invoices: Karnataka gets CGST + SGST, other states IGST.
export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand",
  "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan",
  "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

export type Invoice = {
  id: string;
  invoice_month: string;
  invoice_no: number;
  issued_on: string;
  client_id: string | null;
  client_name: string;
  service: string;
  week_from: number | null;
  week_to: number | null;
  client_state: string | null;
  currency: string;
  taxable: number | null;
  cgst: number | null;
  sgst: number | null;
  igst: number | null;
  total: number;
  razorpay_payment_id: string | null;
  source: string;
};
export const INVOICE_COLS =
  "id, invoice_month, invoice_no, issued_on, client_id, client_name, service, week_from, week_to, client_state, currency, taxable, cgst, sgst, igst, total, razorpay_payment_id, source";

export type Expense = { id: string; spent_on: string; company: string | null; product: string; cost: number; card_fee: number; category: string };
export const EXPENSE_COLS = "id, spent_on, company, product, cost, card_fee, category";

/** Rupees per unit of each currency (today's ECB rate via frankfurter.dev, like the sheet's live rate). */
export async function inrRates(currencies: string[]): Promise<Record<string, number>> {
  const want = Array.from(new Set(currencies.filter((c) => c !== "INR")));
  const rates: Record<string, number> = { INR: 1 };
  if (!want.length) return rates;
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=INR&symbols=${want.join(",")}`, { next: { revalidate: 21600 } });
    const json = (await res.json()) as { rates?: Record<string, number> };
    for (const c of want) if (json.rates?.[c]) rates[c] = 1 / json.rates[c];
  } catch {
    // No rate: those invoices are left out of the rupee totals (the page says so)
  }
  return rates;
}

const n = (v: number | string | null) => Number(v ?? 0);

export type MonthRow = { month: number; income: number; expenses: number; net: number };
export type YearSummary = {
  months: MonthRow[];
  income: number;
  expenses: number;
  net: number;
  gst: number;
  byCategory: { category: string; amount: number; share: number }[];
  byCurrency: { currency: string; total: number; count: number }[];
  missingRates: string[];
};

/** Income (invoice totals incl. GST, in rupees) vs expenses (cost + card fee), by month, as the sheet's Dashboard did. */
export function summarise(invoices: Invoice[], expenses: Expense[], rates: Record<string, number>): YearSummary {
  const months: MonthRow[] = Array.from({ length: 12 }, (_, i) => ({ month: i, income: 0, expenses: 0, net: 0 }));
  const missing = new Set<string>();
  const cur = new Map<string, { total: number; count: number }>();
  let gst = 0;
  for (const i of invoices) {
    const m = Number(i.issued_on.slice(5, 7)) - 1;
    const rate = rates[i.currency];
    const c = cur.get(i.currency) ?? { total: 0, count: 0 };
    c.total += n(i.total);
    c.count += 1;
    cur.set(i.currency, c);
    if (i.currency === "INR") gst += n(i.cgst) + n(i.sgst) + n(i.igst);
    if (!rate) {
      missing.add(i.currency);
      continue;
    }
    months[m].income += n(i.total) * rate;
  }
  const cats = new Map<string, number>();
  for (const e of expenses) {
    const m = Number(e.spent_on.slice(5, 7)) - 1;
    const amt = n(e.cost) + n(e.card_fee);
    months[m].expenses += amt;
    cats.set(e.category, (cats.get(e.category) ?? 0) + amt);
  }
  for (const r of months) r.net = r.income - r.expenses;
  const income = months.reduce((s, r) => s + r.income, 0);
  const spent = months.reduce((s, r) => s + r.expenses, 0);
  return {
    months,
    income,
    expenses: spent,
    net: income - spent,
    gst,
    byCategory: Array.from(cats, ([category, amount]) => ({ category, amount, share: spent ? amount / spent : 0 })).sort((a, b) => b.amount - a.amount),
    byCurrency: Array.from(cur, ([currency, v]) => ({ currency, ...v })).sort((a, b) => b.count - a.count),
    missingRates: Array.from(missing),
  };
}

/** "₹1,23,456" (whole rupees) */
export const inr = (v: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Math.round(v));

/** "₹847.46", "$12.00" */
export const money = (v: number | string | null, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n(v));

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec-9": the month and that month's number, as the sheet numbered them. */
export const invoiceLabel = (i: Pick<Invoice, "invoice_month" | "invoice_no">) => `${MONTHS[Number(i.invoice_month.slice(5, 7)) - 1]}-${i.invoice_no}`;

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
