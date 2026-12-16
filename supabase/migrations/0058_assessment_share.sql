-- StrongM8 app — sharing an assessment with the client
-- Run after 0057. Safe to re-run.
--
--   * the coach Assessment page ends with a note to the client and "Share with client"
--   * client_note: Chirag's note · shared_at: when it was shared (the client's
--     "Your starting point" / retest page shows only shared assessments)
--   * clients already read their own assessments (0002), so no new policy

alter table public.assessments
  add column if not exists client_note text,
  add column if not exists shared_at timestamptz;
