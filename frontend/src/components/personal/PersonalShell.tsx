"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChartColumn, House, Plus, UserRound, WalletCards } from "lucide-react";
import { AddSheetBody } from "@/features/personal/parts/AddSheet";
import { BottomSheet } from "./BottomSheet";
import { OfflineBanner } from "./States";

const TABS = [
  { href: "/app/personnel", label: "Accueil", icon: House },
  { href: "/app/personnel/comptes", label: "Comptes", icon: WalletCards },
  { href: "/app/personnel/analyse", label: "Analyse", icon: ChartColumn },
  { href: "/app/personnel/profil", label: "Profil", icon: UserRound },
] as const;

const isActive = (pathname: string, href: string) =>
  href === "/app/personnel" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

/**
 * Personnel shell: bottom tab bar with the central add button on phones, a left rail with a 480 px column on wide
 * screens (tokens.md). Before the space is opened there is no navigation: onboarding takes the whole screen.
 */
export function PersonalShell({ spaceOpen, children }: { spaceOpen: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [adding, setAdding] = useState(false);
  const [left, right] = [TABS.slice(0, 2), TABS.slice(2)];
  const tab = (t: (typeof TABS)[number]) => {
    const Icon = t.icon;
    const active = isActive(pathname, t.href);
    return (
      <Link key={t.href} href={t.href} className="ps-tab" aria-current={active ? "page" : undefined}>
        <Icon aria-hidden size={24} strokeWidth={active ? 2.2 : 1.8} />
        {t.label}
      </Link>
    );
  };
  return (
    <div className="ps-shell" data-nav={spaceOpen ? "on" : "off"}>
      <main id="main" className="ps-main"><OfflineBanner />{children}</main>
      {spaceOpen ? (
        <nav className="ps-tabbar" aria-label="Navigation Personnel">
          {left.map(tab)}
          <button type="button" className="ps-add" aria-label="Ajouter une opération" aria-haspopup="dialog" onClick={() => setAdding(true)}>
            <Plus aria-hidden size={28} strokeWidth={2.2} />
          </button>
          {right.map(tab)}
        </nav>
      ) : null}
      <BottomSheet open={adding} onClose={() => setAdding(false)} title="Ajouter une opération" detent="large">
        <AddSheetBody onDone={() => setAdding(false)} />
      </BottomSheet>
    </div>
  );
}
