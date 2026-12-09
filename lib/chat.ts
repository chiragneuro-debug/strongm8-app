// Shared chat/media types and column lists (client and server).

export type MessageRow = {
  id: string;
  client_id: string;
  sender: "client" | "coach";
  body: string | null;
  media_upload_id: string | null;
  reply_to_media_id: string | null;
  read_at: string | null;
  created_at: string;
};
export type MediaRow = {
  id: string;
  client_id: string;
  kind: "form_video" | "physique_photo" | "chat_attachment" | "assessment";
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  duration_seconds: number | null;
  caption: string | null;
  set_number: number | null;
  exercise_prescription_id: string | null;
  pose: string | null;
  taken_on: string | null;
  reviewed_at: string | null;
  form_verdict?: "approved" | "needs_work" | null;
  form_note?: string | null;
  form_week?: number | null;
  created_at: string;
};

export const MSG_COLS = "id, client_id, sender, body, media_upload_id, reply_to_media_id, read_at, created_at";
export const MEDIA_COLS =
  "id, client_id, kind, storage_path, mime_type, size_bytes, duration_seconds, caption, set_number, exercise_prescription_id, pose, taken_on, reviewed_at, form_verdict, form_note, form_week, created_at";

/** Fired in the browser when the client has read their chat, to clear the tab badge. */
export const CHAT_READ_EVENT = "strongm8:chat-read";

export type NotificationSettings = { messages: boolean; new_week: boolean; reminders: boolean; email: boolean; reminder_hour: number };
