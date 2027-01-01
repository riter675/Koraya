"use client";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Bell, Ellipsis, Gauge, LifeBuoy, LogOut, Menu, PiggyBank, Settings, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { OrganizationSwitcher } from "@/components/finance/OrganizationSwitcher";
import { CountBadge } from "@/components/ui/CountBadge";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { useNotifications } from "@/features/guidance/queries";
import { useOrganization } from "@/features/organizations/useOrganization";
import { useSession } from "@/features/session/useSession";
import { onUnauthorized } from "@/lib/api/client";
import { isApiError } from "@/lib/errors/api-error";
import { cx } from "@/lib/cx";
import type { Permission } from "@/lib/permissions";
import { currentOpener } from "@/lib/opener";
import { useIndicator } from "@/lib/useIndicator";
import { NAV, routeRequirement } from "./nav";
import { PersonalSpaceLink } from "./PersonalSpaceLink";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { LinkPending } from "@/components/ui/LinkPending";
import { Skeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { ProductTour } from "@/features/tour/ProductTour";

export function AppShell({ children }: { children: ReactNode }) {
  const { orgId, org, permissions, isError, error, refetch, isPending } = useOrganization();
  const session = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeDrawer = useCallback(() => setMobileOpen(false), []);
  // On short screens the lower nav groups sit below the fold: keep the current page's entry visible.
  useEffect(() => {
    document.querySelectorAll<HTMLElement>("[data-nav-scroll]").forEach((box) => {
      const active = box.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;
      const a = active.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - (b.height - a.height) / 2;
    });
  }, [pathname, mobileOpen]);
  const base = `/app/${orgId}`;
  // Route-level gate: a page the role cannot use is not rendered, so it fires no request the backend would refuse.
  // The backend still enforces every permission; this only spares a pointless 403.
  const required = routeRequirement(pathname.slice(base.length));
  const forbidden = !isPending && required?.needs && !permissions.any(...required.needs) ? required : null;

  // Close the mobile drawer on navigation (state adjusted during render, not in an effect).
  const [drawerPath, setDrawerPath] = useState(pathname);
  if (drawerPath !== pathname) { setDrawerPath(pathname); setMobileOpen(false); }
  // A 401 that survived the BFF's own refresh means the session is over.
  useEffect(() => onUnauthorized(() => {
    qc.clear();
    router.replace(`/login?reason=expired&next=${encodeURIComponent(window.location.pathname)}`);
  }), [qc, router]);

  async function signOut() {
    await fetch("/bff/auth/logout", { method: "POST", headers: { "x-koraya-csrf": "1" }, credentials: "same-origin" }).catch(() => undefined);
    qc.clear();
    router.replace("/login");
  }

  const user = session.data?.user;
  const unread = useNotifications().data?.unread ?? 0;
  const nav = (
    <nav aria-label="Navigation principale" className="flex flex-col gap-4">
      {isPending ? (
        <div aria-hidden className="flex flex-col gap-3 px-2.5 pt-1">
          {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-4" />)}
        </div>
      ) : NAV.map((g) => {
        const items = g.items.filter((i) => !i.needs || permissions.any(...i.needs));
        if (items.length === 0) return null;
        return (
          <div key={g.label}>
            <p className="mb-1.5 px-2.5 text-xs font-semibold tracking-[0.07em] text-shell-muted uppercase">{g.label}</p>
            <ul className="flex flex-col gap-0.5">
              {items.map((i) => {
                const href = base + i.href;
                const active = i.href === "" ? pathname === base : pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={i.href}>
                    <Link href={href} aria-current={active ? "page" : undefined} data-tour={`nav-${i.href === "" ? "overview" : i.href.slice(1).replaceAll("/", "-")}`}
                      className={cx("relative flex items-center gap-2.5 min-h-11 lg:min-h-10 rounded-sm px-2.5 py-2 text-sm transition-colors duration-[var(--duration-micro)]",
                        active ? "k-nav-current" : "text-shell-muted hover:bg-shell-hover hover:text-shell-ink")}>
                      <i.Icon aria-hidden className={cx("size-4", active ? "text-shell-active-ink" : "")} />
                      {i.label}
                      <LinkPending />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  const sidebar = (
    <div className="k-shell flex h-full flex-col gap-6 border-r border-shell-edge/25 bg-shell px-3 pt-[calc(1.5rem+var(--k-safe-top))] pb-[calc(1.5rem+var(--k-safe-bottom))]">
      <div className="px-2.5"><Link href={base} aria-label="KORAYA, vue d'ensemble" className="flex min-h-11 items-center lg:min-h-0"><KorayaLogo tone="shell" size={28} /></Link></div>
      <OrganizationSwitcher currentId={orgId} />
      <div data-nav-scroll className="k-scroll-fade min-h-0 flex-1 overflow-y-auto overscroll-contain">{nav}</div>
      <div className="flex flex-col gap-0.5 border-t border-shell-edge/20 pt-3">
        <PersonalSpaceLink />
        <Link href={`/app/help?org=${orgId}&from=${encodeURIComponent(pathname)}`} data-tour="help" className="flex items-center gap-2.5 min-h-11 lg:min-h-10 rounded-sm px-2.5 py-2 text-sm text-shell-muted transition-colors duration-[var(--duration-micro)] hover:bg-shell-hover hover:text-shell-ink">
          <LifeBuoy aria-hidden className="size-4" />Aide et réclamations<LinkPending />
        </Link>
        <Link href="/app/rappels" aria-label={unread > 0 ? `Rappels, ${unread} non lu${unread > 1 ? "s" : ""}` : undefined} className="flex items-center gap-2.5 min-h-11 lg:min-h-10 rounded-sm px-2.5 py-2 text-sm text-shell-muted transition-colors duration-[var(--duration-micro)] hover:bg-shell-hover hover:text-shell-ink">
          <CountBadge count={unread}><Bell aria-hidden className="size-4" /></CountBadge><span className={unread > 0 ? "ml-1.5" : undefined}>Rappels</span><LinkPending />
        </Link>
        <Link href="/app/account" className="flex items-center gap-2.5 min-h-11 lg:min-h-10 rounded-sm px-2.5 py-2 text-sm text-shell-muted transition-colors duration-[var(--duration-micro)] hover:bg-shell-hover hover:text-shell-ink">
          <Settings aria-hidden className="size-4" />
          <span className="min-w-0 truncate">{user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || "Mon compte" : "Mon compte"}</span>
        </Link>
        <button type="button" onClick={signOut} className="flex items-center gap-2.5 min-h-11 lg:min-h-10 rounded-sm px-2.5 py-2 text-sm text-shell-muted transition-colors duration-[var(--duration-micro)] hover:bg-shell-hover hover:text-shell-ink text-left">
          <LogOut aria-hidden className="size-4" />Se déconnecter
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 lg:block">{sidebar}</aside>
      <Drawer open={mobileOpen} onClose={closeDrawer}>{sidebar}</Drawer>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="k-shell k-glass-shell sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-shell-edge/25 px-[max(1rem,var(--k-safe-x))] pt-[calc(0.5rem+var(--k-safe-top))] pb-2 lg:hidden">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label={unread > 0 ? `Ouvrir la navigation, ${unread} rappel${unread > 1 ? "s" : ""} non lu${unread > 1 ? "s" : ""}` : "Ouvrir la navigation"} className="-ml-2.5 flex size-11 items-center justify-center rounded-full text-shell-ink hover:bg-shell-hover">
            <CountBadge count={unread} dot><Menu aria-hidden className="size-5" /></CountBadge>
          </button>
          <KorayaLogo tone="shell" size={24} />
          <span className="min-w-0 max-w-[45%] truncate text-right text-sm font-semibold text-shell-ink">{org?.tradeName || org?.legalName}</span>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[90rem] flex-1 k-gutter-app pt-6 pb-[calc(7rem+var(--k-safe-bottom))] focus:outline-none md:pt-10 lg:px-12 lg:pb-12">
          {isError && isApiError(error) && error.code === "MFA_REQUIRED_BY_ORGANIZATION" ? (
            <ModularEmptyState title="Double authentification requise"
              description="Cette organisation exige la double authentification de tous ses membres. Activez-la sur votre compte : l'accès revient aussitôt, sans vous reconnecter."
              action={<ButtonLink href="/app/account#double-authentification">Activer la double authentification</ButtonLink>} />
          ) : isError ? <ErrorPanel error={error} onRetry={() => void refetch()} title="Organisation inaccessible" />
            : forbidden ? <ModularEmptyState title="Accès réservé" description={`Votre rôle dans cette organisation ne donne pas accès à « ${forbidden.label} ». Demandez à un administrateur si vous en avez besoin.`} />
            : isPending && required?.needs ? <TableSkeleton />
            : <div key={pathname}>{children}</div>}
        </main>
        <ShortcutBar base={base} pathname={pathname} can={(p) => permissions.has(p)} ready={!isPending && !isError} onMore={() => setMobileOpen(true)} />
      </div>
      <ProductTour permissions={permissions} ready={!isPending && !isError} role={org?.myRole} />
    </div>
  );
}

/**
 * Navigation drawer below 1024 px, on the native <dialog>: the focus stays inside, Escape closes it and focus returns to
 * the button that opened it. It closes when the window becomes wide enough for the permanent sidebar.
 */
function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = currentOpener();
      d.showModal();
      d.focus(); // the drawer itself, announced by its name, rather than a ring around its first link
    } else if (!open && d.open) {
      d.close();
      opener.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 64rem)");
    const onChange = () => { if (wide.matches) onClose(); };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [onClose]);
  return (
    <dialog ref={ref} tabIndex={-1} aria-label="Navigation" onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="k-drawer m-0 outline-none h-dvh max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-scrim/35 lg:hidden">
      {open ? (
        <>
          <div aria-hidden className="absolute inset-0" onClick={onClose} />
          <div className="k-drawer-panel relative h-full">{children}</div>
          <button type="button" aria-label="Fermer la navigation" onClick={onClose}
            className="absolute top-[calc(1rem+var(--k-safe-top))] right-[max(1rem,var(--k-safe-x))] flex size-11 items-center justify-center rounded-full bg-surface text-navy">
            <X aria-hidden className="size-5" />
          </button>
        </>
      ) : null}
    </dialog>
  );
}

const SHORTCUTS = [
  { href: "", label: "Aperçu", Icon: Gauge },
  { href: "/transactions", label: "Opérations", Icon: ArrowLeftRight, needs: "TRANSACTION_READ" },
  { href: "/budgets", label: "Budgets", Icon: PiggyBank, needs: "BUDGET_READ" },
] as const;

/**
 * Phones and tablets: the three pages opened most, within thumb reach, then « Plus » for the whole navigation. An entry
 * the role cannot use is not shown, as in the navigation itself.
 */
function ShortcutBar({ base, pathname, can, ready, onMore }: { base: string; pathname: string; can: (p: Permission) => boolean; ready: boolean; onMore: () => void }) {
  const items = SHORTCUTS.filter((s) => !("needs" in s) || (ready && can(s.needs)));
  const current = items.find((s) => (s.href === "" ? pathname === base : pathname.startsWith(base + s.href)));
  const bar = useIndicator<HTMLElement>(current?.href ?? "none", "[data-current]");
  const cls = "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs";
  return (
    <nav ref={bar} aria-label="Raccourcis" className="k-tabs k-shortcuts fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t k-glass-bar lg:hidden">
      {items.map((s) => {
        const on = s === current;
        return <Link key={s.href} href={base + s.href} aria-current={on ? "page" : undefined} data-current={on || undefined} className={cx(cls, on ? "font-bold text-navy" : "font-medium text-navy/85")}><s.Icon aria-hidden className="size-5" strokeWidth={on ? 2.2 : 1.8} />{s.label}</Link>;
      })}
      <button type="button" onClick={onMore} data-current={current ? undefined : true} className={cx(cls, current ? "font-medium text-navy/85" : "font-bold text-navy")}>
        <Ellipsis aria-hidden className="size-5" />Plus
      </button>
    </nav>
  );
}
