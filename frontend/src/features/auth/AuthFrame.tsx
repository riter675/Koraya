import Link from "next/link";
import type { ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { ModularCubeMark } from "@/components/brand/ModularCubeMark";

/**
 * Two-column frame for authentication: an architectural navy panel (large cube, grid of hairlines, signature)
 * and the form. On small screens only the form remains.
 */
export function AuthFrame({ title, intro, children, footer }: { title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside aria-hidden className="relative hidden overflow-hidden bg-navy lg:block">
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#C7CCD6 1px, transparent 1px), linear-gradient(90deg, #C7CCD6 1px, transparent 1px)", backgroundSize: "48px 48px" }} />
        <div className="relative flex h-full flex-col justify-between p-12">
          <KorayaLogo tone="dark" size={26} />
          <div className="flex items-end gap-10">
            <ModularCubeMark theme="onDark" size={180} />
            <p className="max-w-56 pb-2 font-statement text-sm leading-relaxed text-mist">
              Relevés importés, rapprochements, dépenses et piste d&apos;audit, dans un espace structuré.
            </p>
          </div>
          <p className="font-statement text-xs tracking-[0.12em] text-mist uppercase">Finance. Connected. Controlled.</p>
        </div>
      </aside>
      <main id="main" className="flex flex-col px-6 py-8 sm:px-12">
        <div className="lg:hidden"><Link href="/"><KorayaLogo size={22} /></Link></div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-2xl font-bold text-navy">{title}</h1>
          {intro ? <div className="mt-2 text-sm text-muted">{intro}</div> : null}
          <div aria-hidden className="k-signature my-6" />
          {children}
        </div>
        {footer ? <div className="mx-auto w-full max-w-sm text-sm text-muted">{footer}</div> : null}
      </main>
    </div>
  );
}
