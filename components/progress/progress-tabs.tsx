import Link from "next/link";

export default function ProgressTabs({ active }: { active: "week" | "history" | "profile" }) {
  const tabs = [
    ["week", "This week", "/progress"],
    ["history", "History", "/progress/history"],
    ["profile", "My profile", "/progress/profile"],
  ] as const;
  return (
    <nav className="mb-4 flex rounded-xl border border-line bg-white p-1 text-sm">
      {tabs.map(([k, l, href]) => (
        <Link key={k} href={href} className={`flex-1 rounded-lg py-1.5 text-center font-medium ${active === k ? "bg-navy text-white" : "text-muted"}`}>
          {l}
        </Link>
      ))}
    </nav>
  );
}
