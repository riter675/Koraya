"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronsUpDown, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useOrganizations } from "@/features/organizations/useOrganization";
import { ROLE_LABELS } from "@/lib/permissions";
import { cx } from "@/lib/cx";

/**
 * Switching organization navigates to /app/<id> and REMOVES every cached query of the previous organization, so
 * no figure of one organization can render, even briefly, under another's name.
 */
export function OrganizationSwitcher({ currentId }: { currentId: string }) {
  const { data: orgs } = useOrganizations();
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = orgs?.find((o) => o.id === currentId);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key !== "Escape") return; setOpen(false); trigger.current?.focus(); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  function select(id: string) {
    setOpen(false);
    if (id === currentId) return;
    qc.removeQueries({ queryKey: ["org", currentId] });
    router.push(`/app/${id}`);
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 border-y border-shell-edge/20 px-2.5 py-2.5 text-left transition-colors duration-[var(--duration-micro)] hover:bg-shell-hover"
      >
        <Building2 aria-hidden className="size-4 shrink-0 text-shell-muted" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-lg leading-tight font-medium text-shell-ink">{current?.tradeName || current?.legalName || "Organisation"}</span>
          <span className="block truncate text-xs text-shell-muted">{current?.myRole ? ROLE_LABELS[current.myRole] ?? current.myRole : " "}</span>
        </span>
        <ChevronsUpDown aria-hidden className="size-4 text-shell-muted" />
      </button>
      {open ? (
        <div id={menuId} className="absolute top-full right-0 left-0 z-40 k-light mt-1 overflow-hidden rounded-lg border border-line bg-surface shadow-overlay">
          <p className="px-3 pt-2.5 pb-1 text-xs font-medium tracking-wide text-muted uppercase">Vos organisations</p>
          <ul className="max-h-72 overflow-y-auto py-1">
            {(orgs ?? []).map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => select(o.id!)} aria-current={o.id === currentId ? "true" : undefined}
                  className={cx("flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-canvas", o.id === currentId && "bg-forest-soft/60")}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{o.tradeName || o.legalName}</span>
                    <span className="block text-xs text-muted">{o.myRole ? ROLE_LABELS[o.myRole] ?? o.myRole : ""} · {o.defaultCurrency}</span>
                  </span>
                  {o.id === currentId ? <Check aria-hidden className="size-4 text-link" /> : null}
                </button>
              </li>
            ))}
          </ul>
          <Link href="/app/organizations/new" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2 border-t border-line px-3 py-2.5 text-sm font-medium text-link hover:bg-canvas">
            <Plus aria-hidden className="size-4" />Créer une organisation
          </Link>
        </div>
      ) : null}
    </div>
  );
}
