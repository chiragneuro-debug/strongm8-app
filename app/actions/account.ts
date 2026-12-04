"use server";

// "Delete my account" (Me page). Required by the App Store and Google Play, and
// promised in the Privacy Policy: a client's data is erased on request, except
// payment and invoice records (kept 8 years by law).
//
// In order, so a failure part-way leaves nothing half-done that matters:
//  1. stop the membership in Razorpay, so a deleted client is never charged;
//  2. remove their photos and videos from Storage;
//  3. erase their data (erase_client, migration 0029);
//  4. delete their sign-in.

import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { cancelSubscription, razorpayConfigured } from "@/lib/razorpay";
import { coachUserIds, notifyUser } from "@/lib/notify";

const BUCKET = "client-media";
const ENDED = ["cancelled", "completed", "expired"];

export async function deleteMyAccount(confirmText: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  if (confirmText.trim().toUpperCase() !== "DELETE") throw new Error("Type DELETE to confirm.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Something isn't set up on the server. Please message Chirag.");
  const clientId = viewer.client.id;
  const name = viewer.client.name;

  // 1. Membership
  const { data: subs } = await admin.from("subscriptions").select("id, razorpay_subscription_id, status").eq("client_id", clientId);
  const live = (subs ?? []).filter((s) => s.razorpay_subscription_id && !ENDED.includes(String(s.status)));
  if (live.length && !razorpayConfigured()) throw new Error("We couldn't stop your membership payments. Please message Chirag and he'll delete your account.");
  for (const s of live) {
    try {
      await cancelSubscription(s.razorpay_subscription_id as string, false);
    } catch (e) {
      const msg = (e as Error).message ?? "";
      // Already cancelled or finished on Razorpay's side: nothing to stop
      if (!/cancel|complet|expir/i.test(msg)) {
        console.error("delete account: cancel failed", s.razorpay_subscription_id, msg);
        throw new Error("We couldn't stop your membership payments, so nothing was deleted. Please try again, or message Chirag.");
      }
    }
    await admin.from("subscriptions").update({ status: "cancelled" }).eq("id", s.id);
  }

  // 2. Photos and videos: everything under their folder, plus any file the
  // uploads list points to elsewhere
  const paths = new Set<string>();
  const { data: media } = await admin.from("media_uploads").select("storage_path").eq("client_id", clientId);
  for (const m of media ?? []) if (m.storage_path) paths.add(m.storage_path as string);
  for (let offset = 0; ; offset += 1000) {
    const { data: files } = await admin.storage.from(BUCKET).list(clientId, { limit: 1000, offset });
    for (const f of files ?? []) paths.add(`${clientId}/${f.name}`);
    if (!files || files.length < 1000) break;
  }
  const all = Array.from(paths);
  for (let i = 0; i < all.length; i += 100) {
    const { error } = await admin.storage.from(BUCKET).remove(all.slice(i, i + 100));
    if (error) console.error("delete account: storage", error.message);
  }

  // 3. Their data
  const { error: eraseError } = await admin.rpc("erase_client", { p_client: clientId });
  if (eraseError) {
    console.error("delete account: erase", eraseError.message);
    throw new Error("Something went wrong deleting your data. Please message Chirag.");
  }

  // 4. Their sign-in (also removes this phone's notification set-up)
  const { error: authError } = await admin.auth.admin.deleteUser(viewer.userId);
  if (authError) console.error("delete account: auth user", authError.message);

  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", {
      title: `${name} deleted their account`,
      body: "Their data has been erased. Payment records are kept, as the law requires.",
      url: `/coach/clients/${clientId}`,
      tag: `deleted-${clientId}`,
    }).catch(() => {});
  }
  return { ok: true };
}
