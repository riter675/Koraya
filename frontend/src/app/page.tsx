import { BarChart3, House, Plus, User, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { SitePhoto } from "@/components/brand/SitePhoto";
import { cx } from "@/lib/cx";

export const metadata: Metadata = {
  title: { absolute: "KORAYA · D'où vient ce chiffre ?" },
  description: "Pour votre argent et celui de votre entreprise : chaque montant dit s'il est importé, déclaré ou estimé.",
};

const MARKS = [
  { kind: "imported", title: "Importé", text: "Lu dans un relevé de banque ou de mobile money déposé par votre entreprise." },
  { kind: "declared", title: "Déclaré", text: "Saisi par une personne. KORAYA le note tel quel, sans le vérifier." },
  { kind: "estimated", title: "Estimé", text: "Calculé à partir de ce qui précède. Ce n'est jamais un solde certifié." },
];

const STEPS = [
  { title: "Importer", text: "Relevés bancaires, mobile money et grand livre en CSV ou Excel. Doublons détectés, lignes invalides signalées une à une." },
  { title: "Rapprocher", text: "Les correspondances exactes sont confirmées, les autres proposées. Une personne habilitée valide." },
  { title: "Approuver", text: "Dépenses approuvées par une autre personne, puis payées hors plateforme. Budgets par catégorie." },
  { title: "Piloter", text: "Flux importés, répartition par catégorie, taux de rapprochement. Exports CSV et Excel." },
];

const NOT_DONE = [
  "N'exécute aucun paiement et ne détient aucun fonds.",
  "Ne se connecte pas à votre banque : vous importez vos relevés.",
  "N'affiche pas de solde en Entreprise : des flux importés, nommés comme tels.",
  "Ne convertit ni n'additionne des devises différentes.",
];

const CONTROLS = [
  { title: "Sessions protégées", text: "Jetons conservés côté serveur, cookies HttpOnly, protection CSRF, double authentification." },
  { title: "Sept rôles", text: "De Propriétaire à Lecteur. Un auteur ne valide pas sa propre dépense." },
  { title: "Journal d'audit", text: "Écrit en ajout seul : l'application ne peut ni modifier ni effacer un événement." },
  { title: "Clés d'API limitées", text: "Permissions choisies une à une, révocables à tout moment." },
  { title: "Webhooks signés", text: "Envois HTTPS signés, adresses internes refusées, tentatives répétées puis arrêt." },
  { title: "Vos données", text: "Export complet de vos données personnelles et fermeture de compte en libre-service." },
];

const WRAP = "mx-auto w-full max-w-[82rem] px-5 sm:px-8 lg:px-12";
const ACTION = "inline-flex min-h-13 items-center justify-center rounded-action px-6 font-bold transition-[background-color,transform] duration-[var(--duration-micro)] active:translate-y-px";
const PRIMARY = `${ACTION} bg-forest text-on-forest shadow-action hover:bg-forest-hover`;

/** The balance of the example account: what was declared, then what was recorded since (59 500 of 248 350 is 24 %). */
function EstimateBar({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cx("flex gap-1", className)}>
      <span className="w-[24%] border-2 border-hero-accent" />
      <span className="flex-1 bg-hero-accent" />
    </div>
  );
}

function Row({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-line py-2">
      <span className="min-w-0"><span className="block font-bold text-navy">{label}</span>{detail ? <span className="block text-[0.6875rem] text-muted">{detail}</span> : null}</span>
      <span className="font-bold whitespace-nowrap text-navy tabular">{value}</span>
    </div>
  );
}

/** Simplified excerpt of Personnel, built with the page's own type and colours. Fictional; a visible note says so. */
function PersonalExcerpt() {
  return (
    <div aria-hidden className="w-full max-w-[21rem] overflow-hidden rounded-[1.5rem] border border-line bg-canvas text-xs shadow-raised">
      <div className="bg-hero px-4 pt-4 pb-5 text-on-hero">
        <KorayaLogo tone="dark" size={18} />
        <p className="mt-5 text-hero-muted">Solde estimé au 21 décembre</p>
        <p className="k-figure mt-1 text-[2.25rem] leading-none">248 350 <span className="font-sans text-xs tracking-normal">FCFA</span></p>
        <EstimateBar className="mt-4 h-3" />
        <div className="mt-2 flex justify-between"><span><b className="block tabular">59 500</b><span className="text-hero-muted">déclarés</span></span><span className="text-right"><b className="block tabular">+188 850</b><span className="text-hero-muted">depuis</span></span></div>
      </div>
      <div className="px-4 py-3">
        <div className="flex h-1.5 gap-0.5"><span className="w-[66%] bg-chart-in" /><span className="w-[26%] bg-chart-out" /><span className="flex-1 bg-navy" /></div>
        <div className="mt-2 mb-3 grid grid-cols-3 gap-2">
          {[["Banque", "165 000"], ["Mobile money", "64 850"], ["Espèces", "18 500"]].map(([l, v]) => <span key={l}><span className="block text-[0.6875rem] text-muted">{l}</span><b className="text-sm text-navy tabular">{v}</b></span>)}
        </div>
        <p className="py-2 font-display text-base text-navy">Récemment</p>
        <Row label="Recharge crédit" detail="Téléphone · Mobile money · déclarée" value="−2 000" />
        <Row label="Taxi-moto Tokoin" detail="Transport · Espèces · déclarée" value="−3 500" />
      </div>
      <div className="flex items-center justify-between border-t border-line px-5 py-2.5 text-muted">
        <House className="size-4 text-navy" /><Wallet className="size-4" /><BarChart3 className="size-4" /><User className="size-4" />
        <span className="flex size-8 items-center justify-center rounded-full bg-forest text-on-forest"><Plus className="size-4" /></span>
      </div>
    </div>
  );
}

/** Simplified excerpt of Entreprise: one line of a statement beside one entry of the books. Fictional. */
function BusinessExcerpt() {
  const side = (title: string, name: string, account: string, ref: string, tone: string) => (
    <div className={cx("rounded-md border border-line p-4", tone)}>
      <p className="flex items-center justify-between gap-2"><span className="font-display text-base text-navy">{title}</span><span className="flex items-center gap-1.5 text-[0.6875rem] text-muted"><span className="size-2.5 bg-navy" />Importé</span></p>
      <p className="k-figure mt-1 mb-3 text-2xl text-navy">−72 500 FCFA</p>
      <Row label="Libellé" value={name} /><Row label="Compte" value={account} /><Row label="Référence" value={ref} />
    </div>
  );
  return (
    <div aria-hidden className="flex overflow-hidden rounded-lg border border-line bg-canvas text-xs shadow-raised">
      <div className="hidden w-36 shrink-0 flex-col gap-1 bg-hero p-3 text-hero-muted md:flex">
        <KorayaLogo tone="dark" size={16} /><p className="mt-4 mb-2 font-display text-sm text-on-hero">Atelier Nunya</p>
        {["Vue d'ensemble", "Imports", "Transactions"].map((l) => <span key={l} className="px-2 py-1.5">{l}</span>)}
        <span className="rounded-sm bg-hero-accent px-2 py-1.5 font-bold text-hero">Rapprochement</span>
        {["Dépenses", "Budgets"].map((l) => <span key={l} className="px-2 py-1.5">{l}</span>)}
      </div>
      <div className="min-w-0 flex-1 p-4 sm:p-6">
        <p className="font-display text-xl text-navy">S&apos;agit-il de la même opération ?</p>
        <p className="mt-1 mb-4 text-muted">Comparez la date, le montant et le bénéficiaire.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {side("Livres", "Transport du port", "Banque (521)", "OP-1219", "bg-surface")}
          {side("Relevé", "PAIEMENT TRANSPORT", "Mobile money", "MM-7248", "bg-ivory")}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="font-bold text-navy">Écart : 0 FCFA</span>
          <span className="rounded-md bg-forest px-4 py-2.5 font-bold text-on-forest">Maintenir pour confirmer</span>
        </div>
      </div>
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="mt-3 text-xs text-muted">{children}</p>;

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const closed = (await searchParams).account === "closed";
  // The public page always shows the brand as designed, whatever theme the visitor picked in the workspace.
  return (
    <div data-theme="signature" className="overflow-x-clip bg-canvas text-ink">
      <header className={cx(WRAP, "flex min-h-18 items-center justify-between gap-4")}>
        <Link href="/" aria-label="KORAYA, accueil" className="block"><KorayaLogo size={28} /></Link>
        <nav aria-label="Site" className="flex items-center gap-1 text-sm lg:flex-1 lg:justify-end">
          <span className="hidden gap-2 lg:mx-auto lg:flex">
            {[["#personnel", "Personnel"], ["#entreprise", "Entreprise"], ["#securite", "Sécurité"]].map(([href, l]) => (
              <a key={href} href={href} className="inline-flex min-h-11 items-center px-4 font-medium text-navy hover:underline">{l}</a>
            ))}
          </span>
          <Link href="/login" className="inline-flex min-h-11 items-center px-4 font-bold text-navy hover:underline">Se connecter</Link>
          <Link href="/register" className="hidden min-h-11 items-center rounded-md border border-navy px-5 font-bold text-navy hover:bg-ivory sm:inline-flex">Créer un compte</Link>
        </nav>
      </header>

      <main id="main">
        {closed ? (
          <p role="status" className="bg-ivory px-6 py-3 text-center text-sm text-navy">Votre compte a été fermé et vos sessions ont été terminées. Merci d&apos;avoir utilisé KORAYA.</p>
        ) : null}

        <section className="grid sm:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col justify-center px-5 pt-10 pb-10 sm:px-8 sm:py-16 lg:py-24 lg:pr-12 lg:pl-[max(3rem,calc((100vw-82rem)/2+3rem))]">
            <h1 className="max-w-[10ch] font-display text-[clamp(2.75rem,7vw,6rem)] leading-[1.02] tracking-[-0.02em] text-navy">D&apos;où vient ce chiffre ?</h1>
            <p className="mt-6 max-w-[34rem] text-base leading-relaxed text-muted lg:text-lg">
              KORAYA répond, pour votre argent et pour celui de votre entreprise. Chaque montant porte sa marque : importé, déclaré ou estimé.
            </p>
            <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Link href="/register" className={PRIMARY}>Créer un compte</Link>
              <Link href="/login" className={`${ACTION} text-navy hover:underline`}>J&apos;ai déjà un compte</Link>
            </div>
          </div>
          <SitePhoto name="cotonou-tissus" priority sizes="(min-width: 640px) 45vw, 100vw" className="aspect-[5/4] size-full object-[38%_50%] sm:aspect-auto sm:h-full sm:max-h-[44rem] sm:min-h-[30rem]" />
        </section>

        <section aria-labelledby="exemple" className="k-dark bg-hero py-12 text-on-hero lg:py-16">
          <div className={WRAP}>
            <h2 id="exemple" className="font-sans text-sm font-bold tracking-normal text-hero-accent">Solde estimé au 21 décembre</h2>
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
              <p className="k-figure text-[clamp(2.75rem,8vw,5.5rem)] leading-tight">248 350 FCFA</p>
              <p className="pb-3 text-sm text-hero-muted">Compte d&apos;exemple, chiffres fictifs</p>
            </div>
            <EstimateBar className="mt-5 h-12 lg:h-16" />
            <dl className="mt-5 flex gap-8 lg:gap-0">
              <div className="flex flex-col-reverse justify-end lg:w-[24%]"><dt className="text-sm text-hero-muted">déclarés par vous le 1er décembre</dt><dd className="text-xl font-bold tabular lg:text-3xl">59 500</dd></div>
              <div className="flex flex-col-reverse justify-end"><dt className="text-sm text-hero-muted">d&apos;opérations enregistrées depuis</dt><dd className="text-xl font-bold tabular lg:text-3xl">+188 850</dd></div>
            </dl>
          </div>
        </section>

        <section aria-labelledby="marques" className={cx(WRAP, "py-16 lg:py-28")}>
          <h2 id="marques" className="font-display text-3xl text-navy lg:text-[2.75rem] lg:leading-tight">Trois marques, une règle : le doute se voit.</h2>
          <ul className="mt-10 grid gap-x-12 lg:grid-cols-3">
            {MARKS.map((m) => (
              <li key={m.kind} className="flex gap-5 border-t-2 border-navy py-6 lg:flex-col">
                <span aria-hidden data-kind={m.kind} className="k-provenance size-12 shrink-0 lg:size-16" />
                <div><h3 className="font-display text-xl text-navy lg:text-2xl">{m.title}</h3><p className="mt-1.5 max-w-[26rem] text-muted">{m.text}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <section id="personnel" aria-labelledby="personnel-title" className={cx(WRAP, "grid items-center gap-10 pb-20 md:grid-cols-2 lg:grid-cols-[1.25fr_1fr_1fr] lg:gap-14 lg:pb-32")}>
          <SitePhoto name="lome-passantes" sizes="(min-width: 1024px) 460px, (min-width: 768px) 45vw, calc(100vw - 40px)" className="aspect-[5/4] w-full rounded-lg object-[42%_60%] md:aspect-[4/5]" />
          <div className="order-last md:order-none">
            <PersonalExcerpt />
            <Note>Extraits d&apos;interface simplifiés, données fictives.</Note>
          </div>
          <div className="md:col-span-2 md:row-start-1 lg:col-span-1 lg:row-auto">
            <h2 id="personnel-title" className="font-display text-[2.5rem] leading-tight text-navy lg:text-[3.5rem]">Personnel</h2>
            <p className="mt-4 text-lg font-medium text-navy">Espèces, mobile money, banque : notez ce qui entre et ce qui sort, voyez ce que vous avez gardé.</p>
            <p className="mt-3 text-muted">Un espace que personne d&apos;autre ne voit. Rien n&apos;y est partagé avec votre entreprise.</p>
            <Link href="/register" className={`${PRIMARY} mt-7 max-sm:w-full`}>Créer un compte</Link>
          </div>
        </section>

        <section id="entreprise" aria-labelledby="entreprise-title" className="bg-ivory py-16 lg:py-28">
          <div className={WRAP}>
            <div className="grid items-end gap-10 md:grid-cols-[1fr_1.2fr] lg:gap-20">
              <div>
                <h2 id="entreprise-title" className="font-display text-[2.5rem] leading-tight text-navy lg:text-[3.5rem]">Entreprise</h2>
                <p className="mt-4 text-lg font-medium text-navy">Vos relevés, vos livres et vos dépenses, enfin d&apos;accord.</p>
                <p className="mt-3 text-muted">Celui qui déclare une dépense n&apos;est pas celui qui l&apos;approuve. Chaque décision porte un nom et reste au journal d&apos;audit.</p>
                <Link href="/register" className={`${PRIMARY} mt-7 max-sm:w-full`}>Créer un espace</Link>
              </div>
              <SitePhoto name="takoradi-couturiere" sizes="(min-width: 768px) 55vw, calc(100vw - 40px)" className="aspect-[3/2] w-full rounded-lg" />
            </div>
            <div className="mt-12 grid items-start gap-12 lg:mt-20 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
              <ol>
                {STEPS.map((s) => <li key={s.title} className="border-t border-navy py-5"><h3 className="font-display text-xl text-navy">{s.title}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted">{s.text}</p></li>)}
              </ol>
              <BusinessExcerpt />
            </div>
          </div>
        </section>

        <section aria-labelledby="limites" className={cx(WRAP, "grid gap-8 py-16 lg:grid-cols-[1fr_1.8fr] lg:gap-16 lg:py-28")}>
          <div>
            <h2 id="limites" className="font-display text-3xl text-navy lg:text-[2.75rem] lg:leading-tight">Ce que KORAYA ne fait pas</h2>
            <p className="mt-4 text-muted">Un outil de contrôle doit dire exactement ce qu&apos;il montre. Ces limites sont des choix.</p>
          </div>
          <ul className="border-b border-line">
            {NOT_DONE.map((t) => <li key={t} className="border-t border-line py-5 font-display text-xl leading-snug text-navy lg:text-[1.75rem]">{t}</li>)}
          </ul>
        </section>

        <section id="securite" aria-labelledby="controles" className={cx(WRAP, "pb-16 lg:pb-28")}>
          <h2 id="controles" className="font-display text-3xl text-navy lg:text-[2.75rem] lg:leading-tight">Des contrôles intégrés, pas ajoutés après coup</h2>
          <dl className="mt-8 grid gap-x-16 md:grid-cols-2">
            {CONTROLS.map((c) => (
              <div key={c.title} className="grid gap-x-6 gap-y-1 border-t border-line py-5 xl:grid-cols-[12rem_1fr]"><dt className="font-bold text-navy">{c.title}</dt><dd className="text-sm leading-relaxed text-muted">{c.text}</dd></div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="commencer" className="k-dark grid bg-hero text-on-hero sm:grid-cols-[1.2fr_1fr]">
          <SitePhoto name="lome-photographe" sizes="(min-width: 640px) 46vw, 100vw" className="aspect-[3/2] size-full object-[65%_40%] sm:order-last sm:aspect-auto sm:h-full sm:min-h-[26rem]" />
          <div className="flex flex-col items-start justify-center px-5 py-12 sm:px-8 lg:py-24 lg:pr-12 lg:pl-[max(3rem,calc((100vw-82rem)/2+3rem))]">
            <h2 id="commencer" className="font-display max-w-[16ch] text-4xl leading-[1.08] lg:text-[4rem]">Commencez par ce que vous avez en poche.</h2>
            <p className="mt-5 text-hero-muted lg:text-lg">Un premier compte, un premier montant. Le reste suit.</p>
            <Link href="/register" className={`${ACTION} mt-8 bg-hero-accent text-hero hover:bg-on-hero max-sm:w-full`}>Créer un compte</Link>
          </div>
        </section>
      </main>

      <footer className={cx(WRAP, "flex flex-col gap-3 py-10 text-sm text-muted sm:flex-row sm:items-center sm:justify-between")}>
        <KorayaLogo size={24} />
        <p>Finance conçue pour vos ambitions.</p>
        <p>© {new Date().getUTCFullYear()} KORAYA</p>
      </footer>
    </div>
  );
}
