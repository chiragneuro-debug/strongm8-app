import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { WHATS_NEW_TITLE, WhatsNewList } from "@/lib/whats-new";
import MarkSeen from "./mark-seen";

export default async function WhatsNewPage() {
  await requireClient();
  return (
    <>
      <PageHeader eyebrow="What's new" title={WHATS_NEW_TITLE} />
      <p className="-mt-2 mb-4 text-sm text-muted">Thanks for testing the app. Most of this came from your feedback, so keep it coming.</p>
      <WhatsNewList />
      <div className="mt-5 flex flex-col items-center gap-3">
        <Link href="/today" className="w-full rounded-xl bg-navy py-3 text-center text-sm font-semibold text-white">
          Back to Today
        </Link>
        <Link href="/app-feedback" className="text-sm font-semibold text-navy">
          Tell Chirag what you think →
        </Link>
      </div>
      <MarkSeen />
    </>
  );
}
