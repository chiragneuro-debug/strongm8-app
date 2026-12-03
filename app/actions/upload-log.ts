"use server";

// A form video that didn't upload: what went wrong, on which phone. Chirag sees
// these under App feedback; it's how we find out why "it's not uploading".

import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function logUploadFailure(input: {
  message: string;
  stage: "mute" | "upload";
  fileType: string;
  fileSize: number;
  tries: number;
  online: boolean;
  userAgent: string;
}) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") return;
  await createClient()
    .from("upload_failures")
    .insert({
      client_id: viewer.client.id,
      message: input.message.slice(0, 500),
      stage: input.stage,
      file_type: input.fileType.slice(0, 100),
      file_size: Math.round(input.fileSize),
      tries: input.tries,
      online: input.online,
      user_agent: input.userAgent.slice(0, 300),
    });
}
