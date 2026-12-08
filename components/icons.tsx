// Small stroke icons for navigation. 24x24, currentColor.
type P = { className?: string };
const base = {
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const TodayIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M6.5 6.5h11M6.5 17.5h11M4 9v6M20 9v6M8 12h8" /></svg>
);
export const PlanIcon = ({ className }: P) => (
  <svg {...base} className={className}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>
);
export const ProgressIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 19h16" /><path d="M5 15l4-4 3 3 6-7" /></svg>
);
export const ChatIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z" /></svg>
);
export const MeIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
);
export const ClientsIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3 2 3.5 5" /></svg>
);
export const ProgramsIcon = ({ className }: P) => (
  <svg {...base} className={className}><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></svg>
);
export const InboxIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 13l2.5-8h11L20 13v6H4z" /><path d="M4 13h4.5l1 2h5l1-2H20" /></svg>
);
export const CalendarIcon = PlanIcon;
export const PaymentsIcon = ({ className }: P) => (
  <svg {...base} className={className}><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h3" /></svg>
);
export const FinancesIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 20h16M7 16v-5M12 16V8M17 16v-8" /></svg>
);
export const HomeIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" /></svg>
);
export const MoreIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="5.5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="18.5" cy="12" r="1.3" /></svg>
);
export const WaitlistIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="10" cy="8" r="3.5" /><path d="M3.5 20c1-3.5 3.5-5.5 6.5-5.5 1.6 0 3 .5 4.1 1.4M18 14v6M15 17h6" /></svg>
);
export const AiIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M12 3v3M12 18v3M3 12h3M18 12h3M12 8l1.4 2.6L16 12l-2.6 1.4L12 16l-1.4-2.6L8 12l2.6-1.4z" /></svg>
);

export const BellIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" /></svg>
);

export const FeedbackIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M12 4l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 15.8l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z" /></svg>
);

export const LibraryIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M3 9.5v5M6 7v10M6 12h12M18 7v10M21 9.5v5" /></svg>
);
