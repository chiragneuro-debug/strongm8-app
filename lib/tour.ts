// The first-sign-in tour: approved by Chirag 2026-12-01, live for every client.
// Until then it's visible on the coach preview page (/coach/tour-preview)
// and to clients named "Test Client" (made by supabase/tools/create_test_client.sql).
export const TOUR_LIVE = true;

export const tourOn = (clientName: string) => TOUR_LIVE || clientName.trim().toLowerCase().startsWith("test client");
