"use client";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, Settings, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { OrganizationSwitcher } from "@/components/finance/OrganizationSwitcher";
import { ErrorPanel } from "@/components/ui/ErrorPanel";
import { useOrganization } from "@/features/organizations/useOrganization";
import { useSession } from "@/features/session/useSession";
import { onUnauthorized } from "@/lib/api/client";
import { cx } from "@/lib/cx";
import { NAV, routeRequirement } from "./nav";
import { ModularEmptyState } from "@/components/finance/ModularEmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";

export function AppShell({ children }: { children: ReactNode }) {
  const { orgId, permissions, isError, error, refetch, isPending } = useOrganization();
  const session = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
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
  const nav = (
    <nav aria-label="Navigation principale" className="flex flex-col gap-5">
      {NAV.map((g) => {
        const items = g.items.filter((i) => !i.needs || permissions.any(...i.needs));
        if (items.length === 0 || isPending) return null;
        return (
          <div key={g.label}>
            <p className="mb-1.5 px-2.5 text-[0.68rem] font-semibold tracking-[0.14em] text-mist/80 uppercase">{g.label}</p>
            <ul className="flex flex-col gap-0.5">
              {items.map((i) => {
                const href = base + i.href;
                const active = i.href === "" ? pathname === base : pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={i.href}>
                    <Link href={href} aria-current={active ? "page" : undefined}
                      className={cx("relative flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-sm transition-colors duration-[var(--duration-micro)]",
                        active ? "bg-white/10 font-medium text-white" : "text-mist hover:bg-white/5 hover:text-white")}>
                      {active ? <span aria-hidden className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-electric" /> : null}
                      <i.Icon aria-hidden className={cx("size-4", active ? "text-electric-on-navy" : "")} />
                      {i.label}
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
    <div className="flex h-full flex-col gap-6 bg-navy px-3 py-5">
      <div className="px-2.5"><Link href={base} aria-label="KORAYA, vue d'ensemble"><KorayaLogo tone="dark" size={24} /></Link></div>
      <OrganizationSwitcher currentId={orgId} />
      <div className="min-h-0 flex-1 overflow-y-auto">{nav}</div>
      <div className="flex flex-col gap-1 border-t border-white/10 pt-3">
        <Link href="/app/account" className="flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-sm text-mist hover:bg-white/5 hover:text-white">
          <Settings aria-hidden className="size-4" />
          <span className="min-w-0 truncate">{user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || "Mon compte" : "Mon compte"}</span>
        </Link>
        <button type="button" onClick={signOut} className="flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-sm text-mist hover:bg-white/5 hover:text-white">
          <LogOut aria-hidden className="size-4" />Se déconnecter
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 lg:block">{sidebar}</aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" aria-label="Fermer la navigation" className="absolute inset-0 bg-navy/50" onClick={() => setMobileOpen(false)} />
          <div className="relative h-full w-72 max-w-[85%]">{sidebar}</div>
          <button type="button" aria-label="Fermer la navigation" onClick={() => setMobileOpen(false)} className="absolute top-4 right-4 rounded-sm bg-white p-1.5 text-navy">
            <X aria-hidden className="size-5" />
          </button>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label="Ouvrir la navigation" className="rounded-sm p-1.5 text-navy hover:bg-ice">
            <Menu aria-hidden className="size-5" />
          </button>
          <KorayaLogo size={20} />
          <span className="w-8" />
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[90rem] flex-1 px-4 py-6 focus:outline-none md:px-8 md:py-8">
          {isError ? <ErrorPanel error={error} onRetry={() => void refetch()} title="Organisation inaccessible" />
            : forbidden ? <ModularEmptyState title="Accès réservé" description={`Votre rôle dans cette organisation ne donne pas accès à « ${forbidden.label} ». Demandez à un administrateur si vous en avez besoin.`} />
            : isPending && required?.needs ? <TableSkeleton />
            : children}
        </main>
      </div>
    </div>
  );
}
