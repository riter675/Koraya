import Link from "next/link";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <KorayaLogo size={26} />
      <div>
        <p className="k-eyebrow text-gold-ink">Erreur 404</p>
        <h1 className="mt-2 text-3xl text-navy">Cette page n’existe pas</h1>
        <p className="mt-2 text-sm text-muted">Le lien est peut-être incomplet, ou l’élément n’est plus accessible.</p>
      </div>
      <Link href="/" className="inline-flex min-h-11 items-center text-sm font-medium text-link underline-offset-4 hover:underline">Retour à l’accueil</Link>
    </main>
  );
}
