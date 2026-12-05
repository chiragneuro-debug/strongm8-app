import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import BookingPicker, { UpcomingCall } from "./booking-picker";
import { pathwayAllows } from "@/lib/booking";

export const dynamic = "force-dynamic";

export default async function BookPage() {
  const { client } = await requireClient();
  const sb = createClient();
  const [{ data: types }, { data: bookings }, { data: onb }] = await Promise.all([
    sb.from("call_types").select("code, label, duration_minutes, client_statuses, cancel_notice_hours, sort_order").order("sort_order"),
    sb
      .from("bookings")
      .select("id, call_type, starts_at, ends_at, meet_link")
      .eq("client_id", client.id)
      .eq("status", "booked")
      .gt("ends_at", new Date().toISOString())
      .order("starts_at"),
    sb.from("onboarding").select("pathway").eq("client_id", client.id).maybeSingle(),
  ]);
  const pathway = (onb?.pathway as string | undefined) ?? "v2";
  const bookable = (types ?? []).filter((t) => (t.client_statuses as string[]).includes(client.status) && pathwayAllows(t.code, client.status, pathway));
  const upcoming = bookings ?? [];
  const label = (code: string) => (types ?? []).find((t) => t.code === code)?.label ?? "Call";
  const notice = (code: string) => (types ?? []).find((t) => t.code === code)?.cancel_notice_hours ?? 12;
  const free = bookable.filter((t) => !upcoming.some((b) => b.call_type === t.code));

  return (
    <>
      <Link href="/me" className="text-sm font-medium text-navy">
        ← Me
      </Link>
      <PageHeader title="Calls with Chirag" />
      <div className="flex flex-col gap-4">
        {upcoming.length > 0 && (
          <Card>
            <SectionTitle>Booked</SectionTitle>
            <ul className="flex flex-col gap-4">
              {upcoming.map((b) => (
                <UpcomingCall
                  key={b.id}
                  booking={b}
                  label={label(b.call_type)}
                  timeZone={client.timezone}
                  cancelNoticeHours={notice(b.call_type)}
                />
              ))}
            </ul>
          </Card>
        )}
        {free.length > 0 ? (
          <BookingPicker types={free.map((t) => ({ code: t.code, label: t.label, duration: t.duration_minutes }))} timeZone={client.timezone} />
        ) : (
          upcoming.length === 0 && (
            <Card className="text-sm text-muted">There are no calls for you to book right now. Message Chirag in Chat if you need one.</Card>
          )
        )}
        <p className="px-1 text-xs text-muted">Times are shown in your time zone ({client.timezone.replace("_", " ")}).</p>
      </div>
    </>
  );
}
