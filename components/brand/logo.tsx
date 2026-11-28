// PLACEHOLDER brand mark — replace this file (and app/icons, app/apple-icon.tsx)
// when the new StrongM8 logo is ready. Everything else imports from here.

const sizes = {
  sm: "text-lg",
  md: "text-xl",
  lg: "text-3xl",
} as const;

export default function Logo({ size = "md" }: { size?: keyof typeof sizes }) {
  return (
    <span
      className={`inline-flex items-baseline font-extrabold tracking-tight text-navy ${sizes[size]}`}
      aria-label="StrongM8"
    >
      Strong<span className="text-amber">M8</span>
    </span>
  );
}
