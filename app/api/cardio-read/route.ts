import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured } from "@/lib/ai/claude";
import { readCardioScreenshot } from "@/lib/ai/extract";

// Client: reads a fitness tracker screenshot into the cardio log's boxes. The
// picture is read and thrown away (never stored); the client checks the
// numbers before saving.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.role !== "client") return NextResponse.json({ error: "Sign in first." }, { status: 403 });
  if (!aiConfigured()) return NextResponse.json({ error: "Reading screenshots isn't switched on. Please type the numbers in." }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Not set up." }, { status: 500 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || !TYPES.includes(file.type)) return NextResponse.json({ error: "Please choose a screenshot (JPG or PNG)." }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "That picture is too big. Try a screenshot instead of a photo." }, { status: 400 });
  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    return NextResponse.json(await readCardioScreenshot(admin, { mime: file.type, base64 }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "Couldn't read it. Please type the numbers in." }, { status: 500 });
  }
}
