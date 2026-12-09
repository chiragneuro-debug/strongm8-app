"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { CHAT_READ_EVENT } from "@/lib/chat";
import {
  ChatIcon, ClientsIcon, InboxIcon, MeIcon, PlanIcon, ProgramsIcon, ProgressIcon, TodayIcon, CalendarIcon, PaymentsIcon,
  HomeIcon, MoreIcon, WaitlistIcon, FeedbackIcon, AiIcon, BellIcon, LibraryIcon, FinancesIcon,
} from "./icons";

const ICONS = {
  today: TodayIcon,
  plan: PlanIcon,
  progress: ProgressIcon,
  chat: ChatIcon,
  me: MeIcon,
  clients: ClientsIcon,
  programs: ProgramsIcon,
  inbox: InboxIcon,
  calendar: CalendarIcon,
  payments: PaymentsIcon,
  waitlist: WaitlistIcon,
  home: HomeIcon,
  more: MoreIcon,
  feedback: FeedbackIcon,
  ai: AiIcon,
  bell: BellIcon,
  library: LibraryIcon,
  finances: FinancesIcon,
};

export type Tab = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean; badge?: number; also?: string[] };

function isActive(pathname: string, tab: Tab) {
  const match = (href: string) => pathname === href || pathname.startsWith(href + "/");
  return tab.exact ? pathname === tab.href : match(tab.href) || (tab.also ?? []).some(match);
}

// Fixed bottom tab bar (phone). Pass `wide` to also show as a top bar on desktop.
// badgeAt: when the server counted the badges. The chat badge hides on the
// Chat screen, and after the chat is read until a newer count arrives.
export default function TabBar({ tabs, badgeAt }: { tabs: Tab[]; badgeAt?: number }) {
  const pathname = usePathname();
  const [chatRead, setChatRead] = useState(false);
  // A fresh count from the server replaces "read"
  useEffect(() => setChatRead(false), [badgeAt]);
  useEffect(() => {
    const onRead = () => setChatRead(true);
    window.addEventListener(CHAT_READ_EVENT, onRead);
    return () => window.removeEventListener(CHAT_READ_EVENT, onRead);
  }, []);
  return (
    <nav
      aria-label="Main"
      className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur"
    >
      <ul className="mx-auto flex max-w-md">
        {tabs.map((tab) => {
          const Icon = ICONS[tab.icon];
          const active = isActive(pathname, tab);
          const badge = tab.href === "/chat" && badgeAt != null && (active || chatRead) ? 0 : tab.badge;
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
                  active ? "text-navy" : "text-muted"
                }`}
              >
                <span className="relative">
                  <Icon className="h-6 w-6" />
                  {!!badge && (
                    <span className="absolute -right-2 -top-1 min-w-[1.1rem] rounded-full bg-amber px-1 text-center text-[10px] font-bold leading-[1.1rem] text-white">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  )}
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideNav({ tabs }: { tabs: Tab[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Coach" className="flex flex-col gap-1">
      {tabs.map((tab) => {
        const Icon = ICONS[tab.icon];
        const active = isActive(pathname, tab);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
              active ? "bg-navy-tint text-navy" : "text-muted hover:bg-paper hover:text-ink"
            }`}
          >
            <Icon className="h-5 w-5" />
            {tab.label}
            {!!tab.badge && <span className="ml-auto rounded-full bg-amber px-1.5 text-xs font-bold text-white">{tab.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
