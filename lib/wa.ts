/** Digits for tel:/wa.me, with India's 91 added to a bare 10-digit number. Null if it doesn't look like a phone number. */
export function waNumber(phone: string | null | undefined) {
  const d = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (d.length === 10) return "91" + d;
  if (d.length === 11 && d.startsWith("0")) return "91" + d.slice(1);
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** A WhatsApp link with the message filled in; Chirag presses send himself. */
export const waLink = (digits: string, text: string) => `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
