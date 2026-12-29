import Link from "next/link";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { cx } from "@/lib/cx";
import { FOOTER_GROUPS } from "./content";
import { WRAP } from "./parts";

/** Links are 44 px high or more. */
export function SiteFooter() {
  return (
    <footer className="bg-canvas text-navy">
      <div className={cx(WRAP, "pt-12 pb-10 sm:pt-16 sm:pb-12")}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <KorayaLogo size={30} />
          <p className="text-lg font-medium">Finance conçue pour vos ambitions.</p>
        </div>
        <nav aria-label="Pied de page" className="mt-7 grid sm:mt-11 sm:grid-cols-2 lg:grid-cols-4">
          {FOOTER_GROUPS.map((g) => (
            <div key={g.title} className="border-t border-line py-4 sm:py-5">
              <h2 className="text-sm font-bold tracking-normal text-muted">{g.title}</h2>
              <ul className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-1">
                {g.links.map((l) => <li key={l.href}><Link href={l.href} className="inline-flex min-h-12 items-center font-bold underline-offset-4 hover:underline sm:min-h-11 sm:font-medium">{l.label}</Link></li>)}
              </ul>
            </div>
          ))}
        </nav>
        <div className="mt-6 space-y-1.5 leading-relaxed sm:mt-8">
          <p className="font-bold">KORAYA est en version d’essai : il vous montre ce que sera le service avant son ouverture.</p>
          <p>KORAYA n’exécute aucun paiement et ne détient aucun fonds.</p>
          <p className="text-muted">Aperçus d’interface : données fictives.</p>
          <p className="text-muted">© {new Date().getUTCFullYear()} KORAYA</p>
        </div>
      </div>
    </footer>
  );
}
