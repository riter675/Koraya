import { ArrowRight, BookOpenCheck, FileUp, KeyRound, LineChart, Lock, Receipt, ScrollText, ShieldCheck, Users, Webhook } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { CapitalFlows } from "@/components/brand/CapitalFlows";
import { KorayaLogo } from "@/components/brand/KorayaLogo";

export const metadata: Metadata = {
  title: { absolute: "KORAYA · Finance. Connected. Controlled." },
  description: "Importez vos relevés bancaires et mobile money, rapprochez-les de vos livres, faites approuver vos dépenses et gardez la trace de chaque décision.",
};

const MODULES = [
  { n: "01", Icon: FileUp, title: "Importer", text: "Relevés bancaires, mobile money et grand livre en CSV ou Excel. Colonnes associées une fois, doublons détectés, lignes invalides signalées une à une." },
  { n: "02", Icon: BookOpenCheck, title: "Rapprocher", text: "Le moteur confirme seul les correspondances exactes et propose les autres. Une personne habilitée valide ; chaque écart devient une exception à traiter." },
  { n: "03", Icon: Receipt, title: "Approuver", text: "Dépenses déclarées, approuvées par une autre personne, puis payées hors plateforme. Budgets par catégorie, avec alerte et justification en cas de dépassement." },
  { n: "04", Icon: LineChart, title: "Piloter", text: "Flux importés, dépenses et revenus par catégorie, taux de rapprochement. Chaque devise à part, exports CSV et Excel." },
];

const CONTROLS = [
  { Icon: Lock, title: "Sessions protégées", text: "Jetons conservés côté serveur, cookies HttpOnly, protection CSRF. Double authentification par application (TOTP)." },
  { Icon: Users, title: "Rôles et séparation des tâches", text: "Sept rôles, de Propriétaire à Lecteur. Une dépense ou un rapprochement avec écart ne peut pas être validé par son auteur." },
  { Icon: ScrollText, title: "Journal d'audit", text: "Chaque action est enregistrée en ajout seul : l'application ne peut ni modifier ni effacer un événement." },
  { Icon: KeyRound, title: "Clés d'API limitées", text: "Permissions choisies une à une, jamais plus que celles de leur créateur, révocables à tout moment." },
  { Icon: Webhook, title: "Webhooks signés", text: "Envois HTTPS signés, adresses internes refusées, nouvelles tentatives puis désactivation automatique." },
  { Icon: ShieldCheck, title: "Vos données vous appartiennent", text: "Export complet de vos données personnelles et fermeture de compte en libre-service." },
];

const NOT_DONE = [
  "N'exécute aucun paiement et ne détient aucun fonds.",
  "Ne se connecte pas à votre banque : vous importez vos relevés.",
  "N'affiche jamais un « solde » : des flux importés, nommés comme tels.",
  "Ne convertit ni n'additionne des montants de devises différentes.",
];

/**
 * Editorial photograph, pre-encoded at three widths in AVIF and WebP (public/photos). The frame fixes the aspect
 * ratio before the file arrives, so loading never shifts the layout; below the fold it loads lazily.
 */
function Photo({ name, width, height, alt, sizes, className = "", position = "50% 50%" }: {
  name: string; width: number; height: number; alt: string; sizes: string; className?: string; position?: string;
}) {
  const set = (ext: string) => [480, 800, 1120].map((w) => `/photos/${name}-${w}.${ext} ${w}w`).join(", ");
  return (
    <figure className={`relative overflow-hidden rounded-lg bg-navy ${className}`}>
      <picture>
        <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
        <source type="image/webp" srcSet={set("webp")} sizes={sizes} />
        <img src={`/photos/${name}-800.webp`} width={width} height={height} alt={alt} loading="lazy" decoding="async"
          className="absolute inset-0 size-full object-cover" style={{ objectPosition: position }} />
      </picture>
    </figure>
  );
}

/** Small, simplified excerpt of the real interface under each step. Fictional figures; the list carries a visible note. */
function StepView({ children }: { children: ReactNode }) {
  return <div aria-hidden className="rounded-md border border-line bg-canvas px-3 py-2.5 font-mono text-[11px] leading-5 text-ink">{children}</div>;
}

const STEP_VIEWS: ReactNode[] = [
  <StepView key="import">
    <div className="flex justify-between gap-2"><span className="truncate">releve-decembre.csv</span><span className="text-muted">248 lignes</span></div>
    <div className="mt-1 flex justify-between gap-2 border-t border-line pt-1"><span>Doublons écartés</span><span className="tabular-nums">3</span></div>
    <div className="flex justify-between gap-2"><span>Ligne à corriger</span><span className="text-gold-ink tabular-nums">1</span></div>
  </StepView>,
  <StepView key="match">
    <div className="flex justify-between gap-2"><span>VIR-0001</span><span className="text-muted">↔</span><span>F-101</span></div>
    <div className="mt-1 flex justify-between gap-2 border-t border-line pt-1"><span className="tabular-nums">1 250 000 F</span><span className="text-forest">Confirmé</span></div>
  </StepView>,
  <StepView key="approve">
    <div className="flex justify-between gap-2"><span>Déclarée</span><span className="text-muted">Awa K.</span></div>
    <div className="flex justify-between gap-2"><span>Approuvée</span><span className="text-muted">Yao M.</span></div>
    <div className="mt-1 border-t border-line pt-1 text-forest">Deux personnes distinctes</div>
  </StepView>,
  <StepView key="report">
    <div className="flex items-center gap-2"><span className="w-12 text-muted">Entrées</span><span className="h-1.5 w-[78%] rounded-xs bg-chart-in" /></div>
    <div className="mt-1.5 flex items-center gap-2"><span className="w-12 text-muted">Sorties</span><span className="h-1.5 w-[52%] rounded-xs bg-chart-out" /></div>
    <div className="mt-1.5 border-t border-line pt-1">Rapprochement <span className="tabular-nums">92 %</span></div>
  </StepView>,
];

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const closed = (await searchParams).account === "closed";
  // The public page always shows the brand as designed, whatever theme the visitor picked in the workspace.
  return (
    <div data-theme="signature" className="bg-canvas text-ink">
      <header className="k-dark bg-navy">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5">
          <Link href="/" aria-label="KORAYA, accueil"><KorayaLogo tone="dark" size={26} /></Link>
          <nav aria-label="Site" className="flex items-center gap-1 text-sm sm:gap-4">
            <a href="#produit" className="hidden px-2 py-1 text-sand hover:text-white sm:inline">Produit</a>
            <a href="#securite" className="hidden px-2 py-1 text-sand hover:text-white sm:inline">Sécurité</a>
            <Link href="/login" className="px-2 py-1 font-medium text-white hover:text-gold">Se connecter</Link>
            <Link href="/register" className="rounded-sm bg-ivory px-3.5 py-2 font-semibold text-navy hover:bg-white active:translate-y-px transition-[background-color,transform] duration-150">Créer un compte</Link>
          </nav>
        </div>
      </header>

      <main id="main">
        {closed ? (
          <p role="status" className="bg-canvas px-6 py-3 text-center text-sm text-navy">Votre compte a été fermé et vos sessions ont été terminées. Merci d&apos;avoir utilisé KORAYA.</p>
        ) : null}

        <section className="k-dark relative overflow-hidden bg-navy text-white">
          {/* Brand illustration, cropped and faint: capital flows behind the statement. */}
          {/* Phones and tablets: the globe stays a faint backdrop so the statement comes first. */}
          <CapitalFlows labels={false} className="pointer-events-none absolute -right-[30%] -bottom-[30%] w-[34rem] opacity-50 select-none lg:hidden" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-6 pt-16 pb-20 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-20 lg:pb-24">
            <div>
              <p className="k-eyebrow mb-6 text-gold">African roots · Global financial standards</p>
              <h1 className="font-display text-4xl leading-[1.08] font-medium tracking-[-0.015em] sm:text-[3.5rem]">
                Vos relevés, vos livres et vos dépenses, enfin d&apos;accord.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-sand">
                KORAYA rapproche ce que disent votre banque et vos opérateurs mobile money de ce que disent vos livres, fait approuver chaque dépense par une seconde personne et garde la trace de chaque décision.
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-4">
                <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-sm bg-ivory px-6 font-semibold text-navy shadow-[inset_0_-2px_0_var(--color-gold)] hover:bg-white active:translate-y-px transition-[background-color,transform] duration-150">
                  Créer un espace <ArrowRight aria-hidden className="size-4" />
                </Link>
                <Link href="/login" className="inline-flex h-12 items-center px-2 font-medium text-white underline-offset-4 hover:underline">J&apos;ai déjà un compte</Link>
              </div>
            </div>
            {/* Large screens: the globe is the hero image, sharp and labelled with the currencies KORAYA keeps apart. */}
            <div className="relative hidden lg:block">
              <CapitalFlows className="k-globe pointer-events-none mx-auto w-full max-w-[36rem] select-none" />
            </div>
          </div>
        </section>

        <section id="produit" aria-labelledby="produit-title" className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <div className="k-signature mb-6 max-w-xs" aria-hidden />
          <h2 id="produit-title" className="k-reveal max-w-2xl font-display text-3xl font-semibold tracking-tight text-navy">Quatre étapes, un seul enchaînement vérifiable.</h2>
          <div aria-hidden className="relative mt-12 hidden h-px bg-line lg:block">
            <div className="k-thread absolute inset-0 bg-forest" />
          </div>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:mt-6 lg:grid-cols-4">
            {MODULES.map((m, i) => (
              <li key={m.n} className="k-reveal group flex flex-col gap-4 bg-surface p-6 transition-colors duration-200 hover:bg-ivory">
                <span className="flex items-center justify-between">
                  <m.Icon aria-hidden className="size-5 text-forest transition-transform duration-200 group-hover:-translate-y-0.5" />
                  <span className="font-mono text-xs text-muted">{m.n}</span>
                </span>
                <h3 className="text-lg font-bold text-navy">{m.title}</h3>
                <p className="text-sm leading-relaxed text-ink">{m.text}</p>
                <div className="mt-auto pt-2">{STEP_VIEWS[i]}</div>
              </li>
            ))}
          </ol>
          <p className="mt-3 font-mono text-[11px] text-muted">Extraits d&apos;interface simplifiés, données fictives.</p>
        </section>

        <section aria-labelledby="limites-title" className="border-y border-line bg-canvas">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <p className="k-eyebrow text-gold-ink">Périmètre</p>
              <h2 id="limites-title" className="mt-3 font-display text-2xl font-semibold tracking-tight text-navy">Ce que KORAYA ne fait pas, volontairement.</h2>
              <p className="mt-4 text-sm leading-relaxed text-ink">Un outil de contrôle doit dire exactement ce qu&apos;il montre. Ces limites sont des choix de conception.</p>
            </div>
            <ul className="k-reveal grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
              {NOT_DONE.map((t) => <li key={t} className="bg-surface p-5 text-sm leading-relaxed text-navy">{t}</li>)}
            </ul>
          </div>
        </section>

        <section id="securite" aria-labelledby="securite-title" className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <div className="k-signature mb-6 max-w-xs" aria-hidden />
          <h2 id="securite-title" className="k-reveal max-w-2xl font-display text-3xl font-semibold tracking-tight text-navy">Des contrôles intégrés, pas ajoutés après coup.</h2>
          <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {CONTROLS.map((c) => (
              <li key={c.title} className="k-reveal border-l-2 border-sand pl-5">
                <c.Icon aria-hidden className="mb-3 size-5 text-navy" />
                <h3 className="font-bold text-navy">{c.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink">{c.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="cta-title" className="k-dark bg-deep text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-[1.15fr_1fr] md:items-center lg:gap-16 lg:py-20">
            <div className="k-reveal">
              <h2 id="cta-title" className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Pensé pour les entreprises d&apos;Afrique de l&apos;Ouest.</h2>
              <p className="mt-4 max-w-xl text-sand">Franc CFA sans décimales, mobile money et plusieurs devises tenues séparément.</p>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-mist">
                Un paiement reçu sur mobile money, une ligne dans le cahier de caisse : KORAYA importe les deux et les rapproche, pour que chaque encaissement se retrouve dans vos comptes.
              </p>
              <Link href="/register" className="mt-8 inline-flex h-12 items-center gap-2 rounded-sm bg-ivory px-6 font-semibold text-navy hover:bg-white active:translate-y-px transition-[background-color,transform] duration-150">
                Créer un espace <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>
            <Photo
              name="commercante"
              width={1120}
              height={1400}
              alt="Une commerçante vérifie un paiement sur son téléphone derrière le comptoir de sa boutique de tissus, son cahier de caisse ouvert devant elle."
              sizes="(min-width: 1152px) 470px, (min-width: 768px) 42vw, 100vw"
              className="k-reveal aspect-[4/3] md:aspect-[4/5]"
              position="50% 30%"
            />
          </div>
        </section>
      </main>

      <footer className="k-dark bg-navy text-sand">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <KorayaLogo tone="dark" size={22} />
            <p className="mt-3 font-display text-sm italic">Finance conçue pour vos ambitions.</p>
          </div>
          <div className="text-xs sm:text-right">
            <p>Photographies d&apos;illustration.</p>
            <p className="mt-1">© {new Date().getUTCFullYear()} KORAYA</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
