import Logo from "@/components/brand/logo";
import JoinForm from "./join-form";

export const metadata = { title: "Join the StrongM8 waitlist" };

// Public: the website's "Join the waitlist" links here.
export default function JoinPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 py-10">
      <div className="mb-6 flex items-center gap-2">
        <Logo size="lg" />
        <span className="rounded-full bg-amber-tint px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#9A5419]">Beta</span>
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Join the waitlist</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink/80">
        I coach a small number of people at a time, one to one, so new clients join from a waitlist in order. Leave your details and I&apos;ll message you on
        WhatsApp when a spot opens.
      </p>
      <p className="mt-1 text-sm text-muted">Chirag Jain, StrongM8</p>
      <div className="mt-6">
        <JoinForm />
      </div>
    </main>
  );
}
