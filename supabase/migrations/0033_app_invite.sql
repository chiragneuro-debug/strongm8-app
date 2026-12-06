-- Moving clients from Google Sheets to the app (6 Dec 2026): when Chirag sent
-- each one the WhatsApp message with the install guide.
alter table public.clients add column if not exists app_invite_sent_at timestamptz;
