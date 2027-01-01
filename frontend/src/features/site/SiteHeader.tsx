import { cookies } from "next/headers";
import Link from "next/link";
import { KorayaLogo } from "@/components/brand/KorayaLogo";
import { cx } from "@/lib/cx";
import { SESSION_COOKIE, readSession } from "@/lib/server/session";
import { HEADER_LINKS } from "./content";
import { SiteMenu } from "./SiteMenu";

/**
 * Header of the public site: one frosted bar that stays in reach. `over`: the opening photograph starts behind it.
 * A visitor who already has a session is taken to the application instead of the sign-in form. This only chooses a link:
 * the application still checks the session itself.
 */
export async function SiteHeader({ over = false, current }: { over?: boolean; current?: string }) {
  const signedIn = readSession((await cookies()).get(SESSION_COOKIE())?.value) !== null;
  const link = "inline-flex min-h-11 items-center font-bold underline-offset-4 hover:underline";
  return (
    <header data-over={over || undefined} className="k-site-bar k-float-bar k-glass-bar text-navy">
      <div className={"flex min-h-16 items-center gap-6 px-4 whitespace-nowrap sm:px-5 lg:min-h-18 lg:gap-5 lg:px-6 xl:gap-9"}>
        <Link href="/" aria-label="KORAYA, accueil" className="mr-auto flex min-h-11 items-center lg:mr-2 xl:mr-7"><KorayaLogo size={30} /></Link>
        <nav aria-label="Site" className="hidden gap-5 lg:mr-auto lg:flex xl:gap-8">
          {HEADER_LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={current === l.href ? "page" : undefined} className={cx(link, "aria-[current]:underline")}>{l.label}</Link>
          ))}
        </nav>
        {signedIn ? (
          <Link href="/app" className={cx(link, "max-sm:hidden")}>Mon espace</Link>
        ) : (
          <>
            <Link href="/login" className={cx(link, "max-sm:hidden")}>Se connecter</Link>
            <Link href="/register" className="hidden min-h-12 items-center rounded-action bg-forest px-5 font-bold text-on-forest transition-[background-color,box-shadow] duration-[var(--duration-micro)] hover:bg-forest-hover hover:shadow-lift lg:inline-flex xl:px-6">Créer un compte</Link>
          </>
        )}
        <SiteMenu signedIn={signedIn} current={current} />
      </div>
    </header>
  );
}
