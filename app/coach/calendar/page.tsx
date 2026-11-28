import { ComingSoon, PageHeader } from "@/components/ui";

export default function CalendarPage() {
  return (
    <>
      <PageHeader title="Calendar" />
      <ComingSoon title="Calls and bookings" phase="Phase 5">
        Clients book 10-minute follow-ups (30 minutes for onboarding and
        assessment) inside your &ldquo;Available&rdquo; blocks on Google Calendar.
      </ComingSoon>
    </>
  );
}
