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
function Photo({ name, width, height, alt, sizes, className = "", position = "50% 50%", widths = [480, 800, 1120] }: {
  name: string; width: number; height: number; alt: string; sizes: string; className?: string; position?: string;
  /** Encoded widths available in public/photos; the middle one is the fallback. */
  widths?: readonly number[];
}) {
  const set = (ext: string) => widths.map((w) => `/photos/${name}-${w}.${ext} ${w}w`).join(", ");
  return (
    <figure className={`relative overflow-hidden rounded-lg bg-navy ${className}`}>
      <picture>
        <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
        <source type="image/webp" srcSet={set("webp")} sizes={sizes} />
        <img src={`/photos/${name}-${widths[Math.floor(widths.length / 2)]}.webp`} width={width} height={height} alt={alt} loading="lazy" decoding="async"
          className="absolute inset-0 size-full object-cover" style={{ objectPosition: position }} />
      </picture>
    </figure>
  );
}

/**
 * Floating, translucent excerpt laid over the photograph: the payment she is checking, as KORAYA would show it once
 * matched. Decorative and fictional; it repeats nothing the page needs.
 */
function PaymentCard() {
  return (
    <div aria-hidden className="absolute -bottom-2 -left-3 w-[15.5rem] rounded-2xl border border-white/15 bg-deep/70 p-4 shadow-[0_20px_40px_-20px_rgb(0_0_0/0.7)] backdrop-blur-md sm:-left-8 md:bottom-10 md:-left-14">
      <p className="font-mono text-[10px] tracking-[0.14em] text-mist uppercase">Mobile money · reçu</p>
      <p className="mt-1.5 font-display text-2xl text-white tabular-nums">+48 500 F</p>
      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3 text-xs">
        <span className="text-mist">Relevé ↔ livres</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-forest/35 px-2.5 py-1 font-medium text-white">
          <span className="size-1.5 rounded-full bg-[#6fd3a0]" />Rapproché
        </span>
      </div>
    </div>
  );
}

/** Small, simplified excerpt of the real interface under each step. Fictional figures; the list carries a visible note. */
function StepView({ children }: { children: ReactNode }) {
  return <div aria-hidden className="rounded-xl border border-line/70 bg-canvas/70 px-3 py-2.5 font-mono text-[11px] leading-5 text-ink">{children}</div>;
}

const STEP_VIEWS: ReactNode[] = [
  <StepView key="import">
    <div className="flex justify-between gap-2"><span className="truncate">releve-dec.csv</span><span className="text-muted">248 lignes</span></div>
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

        <section id="produit" aria-labelledby="produit-title" className="relative mx-auto overflow-hidden max-w-6xl px-6 py-20 lg:py-28">
          {/* The brand sphere, very faint behind the floating cards: their translucency has something to let through. */}
          <CapitalFlows labels={false} className="pointer-events-none absolute top-16 -right-24 w-[44rem] opacity-50 select-none" />
          <div className="k-signature mb-6 max-w-xs" aria-hidden />
          <h2 id="produit-title" className="k-reveal max-w-2xl font-display text-3xl font-semibold tracking-tight text-navy">Quatre étapes, un seul enchaînement vérifiable.</h2>
          <div aria-hidden className="relative mt-12 hidden h-px bg-line lg:block">
            <div className="k-thread absolute inset-0 bg-forest" />
          </div>
          <ol className="relative mt-12 grid gap-4 sm:grid-cols-2 lg:mt-6 lg:grid-cols-4">
            {MODULES.map((m, i) => (
              <li key={m.n} className="k-reveal group flex flex-col gap-4 rounded-[1.25rem] border border-line/70 bg-surface/65 p-6 shadow-[0_1px_2px_rgb(15_31_46/0.04),0_14px_30px_-18px_rgb(15_31_46/0.22)] backdrop-blur-md transition-[background-color,box-shadow] duration-200 hover:bg-surface/90 hover:shadow-[0_1px_2px_rgb(15_31_46/0.05),0_20px_40px_-18px_rgb(15_31_46/0.3)]">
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
          <p className="relative mt-4 font-mono text-[11px] text-muted">Extraits d&apos;interface simplifiés, données fictives.</p>
        </section>

        <section aria-labelledby="equipe-title" className="mx-auto max-w-6xl px-6 pb-20 lg:pb-28">
          <div className="k-reveal relative">
            <Photo
              name="equipe"
              widths={[640, 1024, 1536]}
              width={1536}
              height={1024}
              alt="Trois collègues autour d'une table de bureau : une femme pointe une ligne d'un relevé imprimé avec son stylo, un jeune homme suit sur la même page, un troisième tient un classeur."
              sizes="(min-width: 1152px) 1104px, calc(100vw - 3rem)"
              className="aspect-[4/3] rounded-[1.75rem] shadow-[0_30px_60px_-34px_rgb(15_31_46/0.45)] md:aspect-[16/9]"
              position="45% 40%"
            />
            <div className="relative mx-4 -mt-16 rounded-2xl border border-white/60 bg-surface/85 p-6 shadow-[0_20px_40px_-24px_rgb(15_31_46/0.4)] backdrop-blur-md md:mx-10 lg:absolute lg:bottom-8 lg:left-8 lg:mx-0 lg:mt-0 lg:max-w-md">
              <p className="k-eyebrow text-gold-ink">Séparation des tâches</p>
              <h2 id="equipe-title" className="mt-3 font-display text-2xl leading-snug font-medium tracking-tight text-navy">Celui qui déclare une dépense n&apos;est pas celui qui l&apos;approuve.</h2>
              <p className="mt-3 text-sm leading-relaxed text-ink">Sept rôles, de Propriétaire à Lecteur. Chaque décision porte le nom de la personne qui l&apos;a prise et reste au journal d&apos;audit.</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="limites-title" className="border-y border-line bg-canvas">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <p className="k-eyebrow text-gold-ink">Périmètre</p>
              <h2 id="limites-title" className="mt-3 font-display text-2xl font-semibold tracking-tight text-navy">Ce que KORAYA ne fait pas, volontairement.</h2>
              <p className="mt-4 text-sm leading-relaxed text-ink">Un outil de contrôle doit dire exactement ce qu&apos;il montre. Ces limites sont des choix de conception.</p>
            </div>
            <ul className="k-reveal grid gap-3 sm:grid-cols-2">
              {NOT_DONE.map((t) => <li key={t} className="rounded-2xl border border-line/70 bg-surface/70 p-5 text-sm leading-relaxed text-navy shadow-[0_10px_24px_-18px_rgb(15_31_46/0.2)]">{t}</li>)}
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

        <section aria-labelledby="cta-title" className="k-dark relative overflow-hidden bg-deep text-white">
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 py-16 md:grid-cols-[1fr_1.05fr] lg:gap-20 lg:py-24">
            <div className="k-reveal">
              <h2 id="cta-title" className="font-display text-3xl leading-[1.12] font-medium tracking-[-0.01em] sm:text-[2.6rem]">
                Votre entreprise avance.
                <br />
                <span className="text-gold italic">Gardez le contrôle de vos finances.</span>
              </h2>
              <Link href="/register" className="mt-10 inline-flex h-12 items-center gap-2 rounded-sm bg-ivory px-6 font-semibold text-navy hover:bg-white active:translate-y-px transition-[background-color,transform] duration-150">
                Créer un espace <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>
            <div className="k-reveal relative mx-auto w-full max-w-[30rem] pb-8 md:pb-0">
              <Photo
                name="commercante"
                width={1120}
                height={1400}
                alt="Une commerçante vérifie un paiement sur son téléphone derrière le comptoir de sa boutique de tissus, son cahier de caisse ouvert devant elle."
                sizes="(min-width: 1152px) 480px, (min-width: 768px) 45vw, 100vw"
                className="aspect-[4/5] rounded-[1.75rem] ring-1 ring-white/10 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)]"
                position="50% 30%"
              />
              <PaymentCard />
            </div>
          </div>
        </section>
      </main>

      <footer className="k-dark bg-navy text-sand">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <KorayaLogo tone="dark" size={22} />
            <p className="mt-3 font-display text-sm italic">Finance conçue pour vos ambitions.</p>
          </div>
          <p className="text-xs">© {new Date().getUTCFullYear()} KORAYA</p>
        </div>
      </footer>
    </div>
  );
}
