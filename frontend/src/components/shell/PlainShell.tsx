"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

/** Frame for pages outside an organization (account, organization creation). */
export function PlainShell({ children, back }: { children: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="min-h-dvh">
      <header className="k-glass-bar sticky top-0 z-30 border-b pt-[var(--k-safe-top)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between k-gutter-app py-2.5">
          <Link href="/app" aria-label="KORAYA, mes organisations" className="flex min-h-11 items-center"><KorayaLogo size={26} /></Link>
          {back ? <Link href={back.href} className="inline-flex items-center gap-1.5 text-sm min-h-11 text-link hover:underline"><ArrowLeft aria-hidden className="size-4" />{back.label}</Link> : null}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl k-gutter-app py-8">{children}</main>
    </div>
  );
}
