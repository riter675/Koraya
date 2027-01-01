"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChartColumn, History, House, Plus, UserRound, WalletCards } from "lucide-react";
import { ModularCubeMark } from "@/components/brand/ModularCubeMark";
import { CountBadge } from "@/components/ui/CountBadge";
import { useNotifications } from "@/features/guidance/queries";
import { AddSheetBody } from "@/features/personal/parts/AddSheet";
import { useIndicator } from "@/lib/useIndicator";
import { AddContext } from "./AddContext";
import { BottomSheet } from "./BottomSheet";
import { OfflineBanner } from "./States";

const HOME = "/app/personnel";
/** `wide`: only in the top bar of wide screens; on a phone the history opens from the home and the accounts. */
const TABS = [
  { href: HOME, label: "Accueil", icon: House },
  { href: `${HOME}/comptes`, label: "Comptes", icon: WalletCards },
  { href: `${HOME}/historique`, label: "Historique", icon: History, wide: true },
  { href: `${HOME}/analyse`, label: "Analyse", icon: ChartColumn },
  { href: `${HOME}/profil`, label: "Profil", icon: UserRound },
] as const;

const isActive = (pathname: string, href: string) =>
  href === HOME ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === `${HOME}/historique` && pathname.startsWith(`${HOME}/operations/`));

function Brand() {
  // Both versions are in the page; the ground they sit on (theme, dark band) decides which one shows.
  return <span className="ps-brand"><ModularCubeMark size={26} className="ps-mark-light" /><ModularCubeMark size={26} theme="onDark" className="ps-mark-dark" />KORAYA <span className="ps-tag">Personnel</span></span>;
}

/**
 * Personnel shell: a tab bar at the bottom of phones and tablets, the same navigation as a top bar on wide screens.
 * Before the space is opened there is no navigation: onboarding takes the whole screen.
 */
export function PersonalShell({ spaceOpen, children }: { spaceOpen: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [adding, setAdding] = useState(false);
  const nav = useIndicator<HTMLElement>(pathname, "[aria-current='page']");
  // Only what concerns this space: the Entreprise reminders have their own badge over there.
  const unread = (useNotifications().data?.items ?? []).filter((n) => n.kind === "MONTHLY_SUMMARY" && !n.read).length;
  const home = spaceOpen && pathname === HOME;
  return (
    <div className="ps-shell k-ground" data-nav={spaceOpen ? "on" : "off"} data-home={home}>
      {spaceOpen ? (
        <nav ref={nav} className="ps-tabbar" aria-label="Navigation Personnel">
          <Brand />
          {TABS.map((t) => {
            const active = isActive(pathname, t.href);
            return (
              <Link key={t.href} href={t.href} className="ps-tab" data-wide={"wide" in t || undefined} aria-current={active ? "page" : undefined}>
                <CountBadge count={t.href === `${HOME}/profil` ? unread : 0} dot><t.icon aria-hidden size={24} strokeWidth={active ? 2.2 : 1.8} /></CountBadge>
                {t.label}{t.href === `${HOME}/profil` && unread > 0 ? <span className="sr-only">, {unread} rappel{unread > 1 ? "s" : ""} non lu{unread > 1 ? "s" : ""}</span> : null}
              </Link>
            );
          })}
          <button type="button" className="ps-add" aria-label="Ajouter une opération" aria-haspopup="dialog" onClick={() => setAdding(true)}>
            <Plus aria-hidden size={26} strokeWidth={2.2} />
            <span className="ps-add-label" aria-hidden>Ajouter une opération</span>
          </button>
        </nav>
      ) : null}
      {home || !spaceOpen ? <header className="ps-topline"><Brand /></header> : null}
      <main id="main" className="ps-main"><OfflineBanner /><AddContext value={spaceOpen ? () => setAdding(true) : null}>{children}</AddContext></main>
      <BottomSheet open={adding} onClose={() => setAdding(false)} title="Ajouter une opération" detent="large">
        <AddSheetBody onDone={() => setAdding(false)} />
      </BottomSheet>
    </div>
  );
}
