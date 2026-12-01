// The first-sign-in tour is shown to clients only once Chirag approves it.
// Until then it's visible on the coach preview page (/coach/tour-preview)
// and to clients named "Test Client" (made by supabase/tools/create_test_client.sql).
export const TOUR_LIVE = false;

export const tourOn = (clientName: string) => TOUR_LIVE || clientName.trim().toLowerCase().startsWith("test client");
