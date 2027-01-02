import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { MARKS } from "./content";

/** Page column: 20 px margins on phones, 40 on tablets, 72 from 1024 px. */
export const WRAP = "mx-auto w-full max-w-[90rem] k-gutter lg:px-18";
/** Left edge of the page column, for blocks whose other half bleeds to the screen edge. */
export const WRAP_LEFT = "pl-[max(1.25rem,var(--k-safe-x))] sm:pl-[max(2.5rem,var(--k-safe-x))] lg:pl-[max(4.5rem,calc((100vw-90rem)/2+4.5rem))]";

const ACTION = "inline-flex min-h-14 items-center justify-center rounded-action px-6 text-center font-bold whitespace-nowrap transition-[background-color,box-shadow,translate] duration-[var(--duration-micro)] active:translate-y-px";
const TONES = {
  forest: "bg-forest text-on-forest hover:bg-forest-hover hover:shadow-lift",
  mint: "bg-hero-accent text-hero hover:bg-on-hero hover:shadow-lift",
  paper: "bg-canvas text-navy hover:bg-ivory",
  outline: "border-[1.5px] border-navy text-navy hover:bg-ivory",
} as const;

export function ActionLink({ href, tone = "forest", className, children }: { href: string; tone?: keyof typeof TONES; className?: string; children: ReactNode }) {
  return <Link href={href} className={cx(ACTION, TONES[tone], className)}>{children}</Link>;
}

/** Secondary link of a section: bold text and an arrow, 44 px high. */
export function ArrowLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={cx("group inline-flex min-h-11 items-center gap-2 font-bold underline-offset-4 hover:underline sm:whitespace-nowrap", className)}>
      {children}<ArrowRight aria-hidden className="size-4 shrink-0 transition-[translate] duration-[var(--duration-transition)] ease-[var(--ease-architect)] group-hover:translate-x-1" />
    </Link>
  );
}

/** Label under a page title. Reads as a state, not as a button. */
export function StatusTag({ children }: { children: ReactNode }) {
  return <p className="mt-5 inline-flex min-h-9 items-center rounded-full border-[1.5px] border-navy px-4 font-bold text-navy sm:mt-7">{children}</p>;
}

/** Opening of a dedicated page. `long`: a title of several long words, set smaller so it fits a phone. */
export function PageIntro({ title, lead, tag, long = false, dark = false }: { title: ReactNode; lead?: string; tag?: ReactNode; long?: boolean; dark?: boolean }) {
  return (
    <div className={dark ? "k-dark bg-hero text-on-hero" : "text-navy"}>
      <div className={cx(WRAP, "pt-11 pb-12 sm:pt-16 sm:pb-16 lg:pt-26 lg:pb-24")}>
        <h1 className={cx("tracking-[-0.03em]", long ? "text-[clamp(2.25rem,11vw,3rem)] leading-[1.05] sm:text-[4.5rem]" : "text-[clamp(2.75rem,16.4vw,4rem)] leading-[0.98] sm:text-[clamp(5.5rem,9vw,8.125rem)]")}>{title}</h1>
        {tag}
        {lead ? <p className="mt-4 max-w-[48rem] text-lg leading-relaxed font-medium sm:mt-7 lg:font-display lg:text-2xl lg:font-normal">{lead}</p> : null}
      </div>
    </div>
  );
}

/** The three provenance marks: they carry the same words and the same drawing as in the application. `compact`: on phones, one pane with a line for each mark (the full texts are on /transparence). */
export function MarkList({ titleLevel = "h3", compact = false }: { titleLevel?: "h2" | "h3"; compact?: boolean }) {
  const Title = titleLevel;
  return (
    <ul className={cx("grid md:grid-cols-3 lg:gap-6", compact ? "k-marks-compact sm:gap-4" : "gap-4")}>
      {MARKS.map((m) => (
        <li key={m.kind} className={cx("k-panel flex md:flex-col lg:p-8", compact ? "gap-4 px-4 py-3 max-sm:items-center sm:gap-5 sm:p-6" : "gap-5 p-6")}>
          <span aria-hidden data-kind={m.kind} className={cx("k-provenance shrink-0 md:size-14 lg:size-16", compact ? "size-8 sm:size-11" : "size-11")} />
          <div>
            <Title className={cx("font-display tracking-[-0.02em] text-navy lg:text-[1.75rem]", compact ? "text-xl sm:text-2xl" : "text-2xl")}>{m.title}</Title>
            {compact ? <p className="text-muted sm:hidden">{m.short}</p> : null}
            <p className={cx("mt-1.5 max-w-[26rem] leading-relaxed text-muted", compact && "max-sm:hidden")}>{m.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-sm text-muted">{children}</p>;
}
