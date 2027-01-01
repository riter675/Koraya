"use client";
import type { ReactNode } from "react";
import { ArchitecturalSectionHeader } from "@/components/finance/ArchitecturalSectionHeader";
import { ReminderList, ReminderPreferences, UsageChoice } from "./business";
import { USAGE } from "./wording";

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section aria-labelledby={id} className="border-t border-line py-8 first-of-type:border-t-0 first-of-type:pt-0"><h2 id={id} className="k-section mb-4 text-navy">{title}</h2>{children}</section>;
}

/** Everything KORAYA may send a person, in one place. Reminder emails link here so stopping them takes one click. */
export function RemindersPage() {
  return (
    <>
      <ArchitecturalSectionHeader eyebrow="Compte personnel" title="Rappels" description="Vous décidez de ce que KORAYA vous rappelle, et où. Ces réglages vous concernent, pas l'organisation." />
      <Block id="r-list" title="Derniers rappels"><ReminderList /></Block>
      <Block id="r-prefs" title="Ce que vous voulez recevoir"><ReminderPreferences /></Block>
      <Block id="r-usage" title={USAGE.title}><UsageChoice /></Block>
    </>
  );
}
