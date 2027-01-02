import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SitePhoto } from "@/components/brand/SitePhoto";
import { BusinessOverview } from "@/features/site/excerpts/BusinessExcerpts";
import { PersonalHome } from "@/features/site/excerpts/PersonalExcerpts";
import { HeroPhoto } from "@/features/site/HeroPhoto";
import { ActionLink, ArrowLink, MarkList, WRAP, WRAP_LEFT } from "@/features/site/parts";
import { SiteHeader } from "@/features/site/SiteHeader";
import { cx } from "@/lib/cx";

export const metadata: Metadata = {
  title: { absolute: "KORAYA · D’où vient ce chiffre ?" },
  description: "Suivez votre argent et celui de votre entreprise : chaque montant dit s’il est importé, déclaré ou estimé.",
};

const PRODUCT_TITLE = "font-display text-[1.75rem] leading-none tracking-[-0.03em] sm:text-[clamp(4.5rem,9.6vw,6rem)] xl:text-[clamp(4.75rem,calc(11vw-3.9rem),6.25rem)]";

/** Title, one sentence, one main action and one link: the same shape for both products. Phones keep the link only: the opening and the end of the page already offer the account. */
function ProductText({ id, title, action, link, className, children }: { id: string; title: string; action: ReactNode; link: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cx("sm:grid sm:grid-cols-[auto_1fr] sm:gap-x-8 xl:block", className)}>
      <h2 id={id} className={PRODUCT_TITLE}>{title}</h2>
      <div>
        <p className="mt-2 max-w-[24rem] leading-snug font-medium sm:mt-1 sm:text-lg xl:mt-7 xl:font-display xl:text-2xl xl:font-normal">{children}</p>
        <div className="mt-1 flex flex-col items-start gap-1 sm:mt-4 md:flex-row md:items-center md:gap-4 xl:mt-6 xl:flex-col xl:items-start xl:gap-2"><div className="max-sm:hidden">{action}</div>{link}</div>
      </div>
    </div>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const closed = (await searchParams).account === "closed";
  return (
    <>
      {closed ? (
        <p role="status" className="bg-ivory px-6 py-3 text-center text-sm text-navy">Votre compte a été fermé et vos sessions ont été terminées. Merci d’avoir utilisé KORAYA.</p>
      ) : null}
      <div className="relative">
        <SiteHeader over />
        <main id="main">
          {/* Phones: the opening is exactly one screen and says it all (what KORAYA does, both products, the account). It grows when the text is enlarged. */}
          <section className="relative max-sm:flex max-sm:min-h-svh max-sm:flex-col lg:h-[clamp(40rem,62.5vw,60rem)]">
            <div className="k-site-veil overflow-hidden bg-hero max-sm:absolute max-sm:inset-x-0 max-sm:top-0 max-sm:bottom-20 sm:relative sm:h-[min(108vw,60rem)] lg:absolute lg:inset-0 lg:h-full">
              <HeroPhoto className="size-full object-cover object-[22%_50%] sm:object-[50%_100%] lg:object-[50%_90%]" />
            </div>
            <div className="max-sm:relative max-sm:flex max-sm:flex-1 max-sm:flex-col lg:absolute lg:top-[38.5%] lg:left-[42.5%]">
              <h1 className="text-[clamp(3.25rem,17vw,4.75rem)] max-sm:mt-28 max-sm:mb-16 max-sm:ml-[max(1.25rem,var(--k-safe-x))] sm:absolute sm:top-25 leading-[0.98] tracking-[-0.03em] text-on-hero sm:left-[max(2.5rem,var(--k-safe-x))] sm:text-[clamp(5rem,13vw,8.125rem)] lg:static lg:text-[clamp(5.5rem,9vw,8.125rem)] lg:leading-[0.96] lg:text-navy">
                D’où vient<br />ce chiffre ?
              </h1>
              <div className="k-glass relative mx-3 rounded-[22px] p-4 max-sm:mt-auto max-sm:mb-[calc(0.75rem+var(--k-safe-bottom,0px))] sm:mx-8 sm:-mt-14 sm:flex sm:items-center sm:justify-between sm:gap-8 sm:p-7 lg:mx-0 lg:mt-8 lg:block lg:w-fit lg:p-7">
                <p className="max-w-[24rem] text-lg leading-snug font-medium text-pretty text-navy lg:max-w-[27rem]">Suivez votre argent et celui de votre entreprise. Chaque montant dit d’où il vient.</p>
                <div className="mt-4 flex flex-wrap gap-2.5 sm:mt-0 sm:shrink-0 lg:mt-6">
                  <ActionLink href="/personnel" className="max-sm:grow max-sm:px-3">Pour moi</ActionLink>
                  <ActionLink href="/entreprise" tone="outline" className="max-sm:grow max-sm:px-3 lg:border-canvas lg:bg-canvas">Pour mon entreprise</ActionLink>
                </div>
                <ArrowLink href="/register" className="mt-1.5 w-full justify-center text-navy sm:hidden">Créer un compte</ArrowLink>
              </div>
            </div>
          </section>

          <section aria-labelledby="marques" className={cx(WRAP, "pt-10 pb-8 sm:pt-28 sm:pb-24 lg:pt-30 lg:pb-24")}>
            <h2 id="marques" className="mb-4 max-w-[22ch] font-display text-[1.75rem] leading-tight tracking-[-0.02em] text-navy sm:mb-10 sm:max-w-none sm:text-[2.75rem] lg:mb-14 lg:text-[clamp(2.75rem,4.45vw,4rem)]">Trois marques, une règle : le doute se voit.</h2>
            <MarkList compact />
            <ArrowLink href="/transparence#marques" className="mt-1 text-navy sm:hidden">Comment lire un montant</ArrowLink>
          </section>

          {/* Phones: each product is one short pane, photograph beside text; the interface excerpts are on its own page. */}
          {/* Personnel: pale green ground, the photograph on the left, the phone across the edge. */}
          <section id="personnel" aria-labelledby="personnel-title" className="k-product relative scroll-mt-4 text-navy sm:bg-ivory xl:grid xl:min-h-[56.25rem] xl:grid-cols-[52.8%_1fr] xl:items-center">
            <div className="relative overflow-hidden sm:h-[min(82vw,46rem)] xl:static xl:h-full">
              <SitePhoto name="abuja-telephone" sizes="(min-width: 1280px) 53vw, (min-width: 640px) 65vw, 60vw" className="size-full object-[62%_30%] max-sm:absolute max-sm:inset-0 sm:object-[50%_30%] sm:w-[65%] xl:w-full" />
              <div className="absolute w-[17.75rem] max-sm:hidden sm:top-[7%] sm:right-10 sm:origin-top-right xl:top-1/2 xl:right-auto xl:left-[45.3%] xl:origin-center xl:-translate-y-1/2">
                <div className="k-glass-frame"><PersonalHome /></div>
              </div>
            </div>
            <ProductText id="personnel-title" title="Personnel" className="k-gutter max-sm:px-4! max-sm:pt-5 max-sm:pb-2 sm:py-14 lg:px-18 xl:ml-[calc(19.75rem-7.5vw)] xl:p-0"
              action={<ActionLink href="/register">Créer un compte</ActionLink>} link={<ArrowLink href="/personnel">Découvrir Personnel</ArrowLink>}>
              Notez ce qui entre et ce qui sort. Voyez ce que vous avez gardé.
            </ProductText>
          </section>

          {/* Entreprise: paper ground, mirrored, the workspace across the bottom edge of the photograph. */}
          <section id="entreprise" aria-labelledby="entreprise-title" className="k-product relative scroll-mt-4 text-navy xl:h-[65rem]">
            <div className="relative overflow-hidden sm:h-[min(67vw,42rem)] xl:absolute xl:top-0 xl:right-0 xl:h-[38.75rem] xl:w-[58.3%]">
              <SitePhoto name="cotonou-tissus" sizes="(min-width: 1280px) 65vw, (min-width: 640px) 100vw, 60vw" className="size-full object-[30%_50%] max-sm:absolute max-sm:inset-0 sm:object-[0%_50%] xl:object-[30%_50%]" />
              <div className="absolute w-[22rem] origin-top-right max-sm:hidden sm:top-[16%] sm:right-10 sm:scale-[0.7] xl:hidden"><div className="k-glass-frame"><BusinessOverview /></div></div>
            </div>
            <div className="hidden xl:absolute xl:top-[27.5rem] xl:right-[max(3.5rem,calc((100vw-90rem)/2+3.5rem))] xl:block xl:w-[min(53.75rem,60vw)]"><div className="k-glass-frame"><BusinessOverview /></div></div>
            <ProductText id="entreprise-title" title="Entreprise" className="k-gutter max-sm:px-4! max-sm:pt-5 max-sm:pb-2 sm:py-14 lg:px-18 xl:absolute xl:top-36 xl:left-[max(4.5rem,calc((100vw-90rem)/2+4.5rem))] xl:w-[min(27rem,32vw)] xl:p-0"
              action={<ActionLink href="/register">Créer un espace</ActionLink>} link={<ArrowLink href="/entreprise">Découvrir Entreprise</ArrowLink>}>
              Vos relevés, vos livres et vos dépenses, enfin d’accord.
            </ProductText>
          </section>

          <section id="securite" aria-labelledby="confiance" className="scroll-mt-4 bg-ivory text-navy max-sm:mt-8"><div className={cx(WRAP, "py-8 sm:py-28 lg:py-32")}>
            <h2 id="confiance" className="max-w-[63rem] font-display text-[1.75rem] leading-[1.1] tracking-[-0.03em] sm:text-[clamp(3.5rem,8.4vw,4.5rem)] lg:text-[6rem] lg:leading-[0.98]">KORAYA n’exécute aucun paiement et ne détient aucun fonds.</h2>
            <div className="mt-3 flex flex-col items-start sm:mt-12 sm:flex-row sm:gap-10">
              <ArrowLink href="/transparence#limites">Ce que KORAYA ne fait pas</ArrowLink>
              <ArrowLink href="/securite">Comment vos données sont protégées</ArrowLink>
            </div>
          </div></section>

          <section aria-labelledby="commencer" className="k-dark grid bg-hero text-on-hero sm:grid-cols-[1.3fr_1fr] lg:grid-cols-[54.2%_1fr]">
            <SitePhoto name="lome-photographe" sizes="(min-width: 640px) 46vw, 100vw" className="size-full object-[60%_40%] max-sm:hidden sm:order-last sm:h-full sm:min-h-[28rem] lg:min-h-[35rem]" />
            <div className={cx(WRAP_LEFT, "flex flex-col items-start justify-center py-9 pr-5 sm:pr-10")}>
              <h2 id="commencer" className="max-w-[21ch] font-display text-[clamp(1.75rem,8.2vw,2rem)] leading-[1.15] tracking-[-0.02em] sm:text-[2.75rem] lg:text-[4rem] lg:leading-[1.1]">Commencez par ce que vous avez en poche.</h2>
              <p className="mt-3 text-hero-muted sm:mt-5 lg:text-lg">Un premier compte, un premier montant. Le reste suit.</p>
              <ActionLink href="/register" tone="mint" className="mt-5 max-sm:w-full sm:mt-6">Créer un compte</ActionLink>
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
