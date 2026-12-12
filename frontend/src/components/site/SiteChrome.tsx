import Link from "next/link";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

/** Header of the public pages. Section links point at the homepage so they work from any public page. */
export function SiteHeader() {
  return (
    <header className="k-dark bg-navy">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-6">
        <Link href="/" aria-label="KORAYA, accueil" className="shrink-0">
          {/* Very narrow phones: the symbol alone, so both account links keep one line. */}
          <span className="max-[379px]:hidden"><KorayaLogo tone="dark" size={24} /></span>
          <span className="hidden max-[379px]:inline"><KorayaLogo tone="dark" layout="symbol" size={24} /></span>
        </Link>
        <nav aria-label="Site" className="flex items-center gap-1 text-sm whitespace-nowrap sm:gap-4">
          <Link href="/#parcours" className="hidden px-2 py-1 text-sand hover:text-white sm:inline">Produit</Link>
          <Link href="/#securite" className="hidden px-2 py-1 text-sand hover:text-white sm:inline">Sécurité</Link>
          <Link href="/login" className="px-2 py-1 font-medium text-white hover:text-gold">Se connecter</Link>
          <Link href="/register" className="rounded-sm bg-ivory px-3 py-2 font-semibold text-navy hover:bg-white sm:px-3.5">Créer un compte</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="k-dark border-t border-white/10 bg-navy text-sand">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <KorayaLogo tone="dark" size={22} />
          <p className="mt-3 font-display text-sm italic">Finance conçue pour vos ambitions.</p>
        </div>
        <div className="flex flex-col gap-2 text-xs sm:items-end">
          <Link href="/securite" className="hover:text-white">Sécurité : détails techniques</Link>
          <p>© {new Date().getUTCFullYear()} KORAYA</p>
        </div>
      </div>
    </footer>
  );
}
