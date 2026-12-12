// Server actions: in production Next.js replaces a thrown error's message with
// "An error occurred in the Server Components render...", so the client never
// sees why. Actions return { error } instead, and the form unwraps it.

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Server side: run the action, turning a thrown Error into a returned message. */
export async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    console.error(e);
    return { ok: false, error: (e as Error)?.message || "Something went wrong. Please try again, or message Chirag." };
  }
}

/** Client side: get the data back, or throw the message so the form's catch shows it. */
export async function unwrap<T>(p: Promise<ActionResult<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
