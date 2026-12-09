"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

/** Frame for pages outside an organization (account, organization creation). */
export function PlainShell({ children, back }: { children: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 md:px-8">
          <Link href="/app" aria-label="KORAYA, mes organisations"><KorayaLogo size={22} /></Link>
          {back ? <Link href={back.href} className="inline-flex items-center gap-1.5 text-sm text-electric-ink hover:underline"><ArrowLeft aria-hidden className="size-4" />{back.label}</Link> : null}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 md:px-8">{children}</main>
    </div>
  );
}
