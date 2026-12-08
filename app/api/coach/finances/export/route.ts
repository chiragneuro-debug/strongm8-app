import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { EXPENSE_COLS, INVOICE_COLS, invoiceLabel, toCsv, type Expense, type Invoice } from "@/lib/finances";

// A year's invoices or expenses as CSV (opens in Excel / Sheets), coach only.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "coach") return new Response("Coach only.", { status: 403 });
  const admin = createAdminClient();
  if (!admin) return new Response("Server not configured.", { status: 500 });
  const url = new URL(req.url);
  const year = Number(url.searchParams.get("year")) || new Date().getFullYear();
  const kind = url.searchParams.get("kind") === "expenses" ? "expenses" : "invoices";
  const from = `${year}-01-01`;
  const to = `${year + 1}-01-01`;

  const rows: unknown[][] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } =
      kind === "invoices"
        ? await admin.from("invoices").select(INVOICE_COLS).gte("issued_on", from).lt("issued_on", to).order("issued_on").order("invoice_no").range(i, i + 999)
        : await admin.from("expenses").select(EXPENSE_COLS).gte("spent_on", from).lt("spent_on", to).order("spent_on").range(i, i + 999);
    if (error) return new Response(error.message, { status: 500 });
    for (const r of data ?? []) {
      if (kind === "invoices") {
        const v = r as Invoice;
        rows.push([v.invoice_no, invoiceLabel(v), v.issued_on, v.client_name, v.service, v.week_from, v.week_to, v.client_state, v.currency, v.taxable, v.cgst, v.sgst, v.igst, v.total, v.razorpay_payment_id]);
      } else {
        const v = r as Expense;
        rows.push([v.spent_on, v.company, v.product, v.cost, v.card_fee || "", v.category]);
      }
    }
    if ((data ?? []).length < 1000) break;
  }
  const head =
    kind === "invoices"
      ? ["Invoice No", "Month-No", "Date", "Client Name", "Service", "Week From", "Week To", "Client State", "Currency", "Taxable Amount", "CGST", "SGST", "IGST", "Total Amount", "Razorpay Payment ID"]
      : ["Date", "Company", "Product", "Cost", "Intl Card Fee", "Category"];
  return new Response(toCsv([head, ...rows]), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="strongm8-${kind}-${year}.csv"`,
      "cache-control": "no-store",
    },
  });
}
