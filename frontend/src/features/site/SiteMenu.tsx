"use client";
import Link from "next/link";
import { useRef } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { MENU_LINKS } from "./content";

/**
 * Full-screen menu below 1024 px, on the native <dialog>: focus trap, Escape and the return of focus to the button come
 * from the browser. The footer repeats every link, so nothing depends on this menu.
 */
export function SiteMenu({ signedIn, current }: { signedIn: boolean; current?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => ref.current?.close();
  const button = "-mr-3 inline-flex min-h-11 min-w-11 items-center justify-center px-3 font-bold";
  return (
    <div className="lg:hidden">
      <button type="button" aria-haspopup="dialog" onClick={() => ref.current?.showModal()} className={button}>Menu</button>
      <dialog ref={ref} aria-label="Menu" className="k-dark m-0 h-dvh max-h-none overscroll-contain w-full max-w-none bg-hero text-on-hero">
        <div className="flex min-h-full flex-col k-gutter pt-[var(--k-safe-top)] pb-[calc(2rem+var(--k-safe-bottom))]">
          <div className="flex min-h-16 items-center justify-between">
            <Link href="/" onClick={close} aria-label="KORAYA, accueil" className="flex min-h-11 items-center"><KorayaLogo tone="dark" size={30} /></Link>
            <button type="button" onClick={close} className={button}>Fermer</button>
          </div>
          <nav aria-label="Menu du site" className="my-auto flex flex-col py-8">
            {MENU_LINKS.map((l) => (
              <Link key={l.href} href={l.href} onClick={close} aria-current={current === l.href ? "page" : undefined}
                className="flex min-h-14 items-center font-display text-[clamp(2rem,11vw,2.75rem)] tracking-[-0.025em] underline-offset-8 hover:underline aria-[current]:underline">{l.label}</Link>
            ))}
          </nav>
          <div className="grid gap-2 text-center font-bold">
            {signedIn ? (
              <Link href="/app" onClick={close} className="flex min-h-14 items-center justify-center rounded-action bg-hero-accent text-hero">Mon espace</Link>
            ) : (
              <>
                <Link href="/register" onClick={close} className="flex min-h-14 items-center justify-center rounded-action bg-hero-accent text-hero">Créer un compte</Link>
                <Link href="/login" onClick={close} className="flex min-h-14 items-center justify-center rounded-action">Se connecter</Link>
              </>
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}
