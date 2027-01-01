import type { Insight, NotificationKind } from "./queries";

const monthFmt = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
/** "2026-12" -> "décembre 2026" */
export const monthName = (month: string) => monthFmt.format(new Date(`${month}-01T00:00:00Z`));

/** [n] months before or after, on calendar months only. */
export function moveMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export const REMINDERS: Record<NotificationKind, { label: string; when: string }> = {
  APPROVALS_WAITING: { label: "Dépenses à approuver", when: "Quand une dépense attend votre décision depuis plus d'un jour." },
  MONTH_REVIEW_DUE: { label: "Revue du mois", when: "Entre le 3 et le 10, si le mois précédent n'a pas été revu." },
  MONTHLY_SUMMARY: { label: "Bilan personnel du mois", when: "Au début du mois, si vous avez noté des opérations le mois précédent." },
};

export interface Reminder { kind?: NotificationKind; organizationId?: string; organizationName?: string | null; period?: string | null }

/** What a reminder says and where it leads. The figures are on the screen it opens, never in the reminder. */
export function describeReminder(r: Reminder): { text: string; href: string } {
  const where = r.organizationName ? ` · ${r.organizationName}` : "";
  const month = r.period ? monthName(r.period) : "du mois dernier";
  switch (r.kind) {
    case "APPROVALS_WAITING": return { text: `Des dépenses attendent votre décision${where}`, href: `/app/${r.organizationId}/expenses?status=SUBMITTED` };
    case "MONTH_REVIEW_DUE": return { text: `Revue à faire : ${month}${where}`, href: `/app/${r.organizationId}/month-review${r.period ? `?month=${r.period}` : ""}` };
    case "MONTHLY_SUMMARY": return { text: `Votre bilan est prêt : ${month}`, href: `/app/personnel/bilan${r.period ? `?mois=${r.period}` : ""}` };
    default: return { text: "Rappel", href: "/app" };
  }
}

export const INSIGHT_QUESTION: Record<Insight, string> = {
  MONTHLY_SUMMARY: "Ce bilan vous a-t-il été utile ?",
  MONTH_REVIEW: "Cette revue vous a-t-elle été utile ?",
};

/** Shared by both spaces and by the privacy page, so the promise is written once. */
export const USAGE = {
  title: "Mesure d'utilisation",
  question: "Acceptez-vous que KORAYA compte les étapes que vous terminez ?",
  explain: "Par exemple « un relevé importé » ou « un solde déclaré », pour savoir ce qui aide et ce qui bloque. Jamais un montant, un libellé, une catégorie ni un nom. Refuser ne change rien à votre utilisation.",
  withdraw: "Si vous refusez plus tard, les étapes déjà comptées sont effacées.",
};
