import PageLoading from "@/components/page-loading";

// Moving between Progress screens (This week, History, My profile, or another
// week) stays inside one segment, so the app-wide loading screen doesn't show
// and a tap looked ignored while the page loaded (Chetan, 15 Dec).
export default function Loading() {
  return <PageLoading />;
}
