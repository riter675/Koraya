import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: "Sécurité : détails techniques",
  description: "Comment KORAYA protège les accès, sépare les responsabilités, trace les décisions et traite les données : le détail technique.",
};

/**
 * Technical security notes for IT teams. Every line describes a mechanism that exists in the code base today; the
 * homepage tells the same story as user benefits. Change one, check the other.
 */
const GROUPS = [
  {
    title: "Accès et sessions",
    items: [
      "Jetons de session opaques conservés côté serveur ; le navigateur ne reçoit qu'un cookie HttpOnly, jamais un jeton lisible par le script de la page.",
      "Protection contre la falsification de requêtes (CSRF) sur les appels qui modifient des données.",
      "Double authentification par application (TOTP), avec codes de secours. Une organisation peut l'exiger de tous ses membres.",
      "Session fermée après une heure d'inactivité ; détection de la réutilisation d'un jeton de rafraîchissement.",
      "Limitation du nombre de tentatives de connexion, d'inscription et de réinitialisation du mot de passe.",
    ],
  },
  {
    title: "Rôles et séparation des tâches",
    items: [
      "Sept rôles, de Propriétaire à Lecteur ; chaque permission est vérifiée par le serveur à chaque appel, l'interface ne fait que masquer ce qui n'est pas permis.",
      "Une dépense ne peut pas être approuvée ni refusée par la personne qui l'a déclarée.",
      "Un rapprochement manuel avec un écart de montant doit être validé par une autre personne que son auteur.",
      "Les données de chaque organisation sont isolées au niveau de la base de données (sécurité au niveau des lignes, PostgreSQL).",
    ],
  },
  {
    title: "Traçabilité",
    items: [
      "Journal d'audit en ajout seul : l'application ne peut ni modifier ni effacer un événement, et la consultation du journal est elle-même journalisée.",
      "Chaque événement indique qui, quoi, quand, sur quel élément et avec quel résultat, avec une référence technique de la requête.",
    ],
  },
  {
    title: "Fichiers et données",
    items: [
      "Les relevés et justificatifs déposés sont analysés par un antivirus avant d'être acceptés ; un fichier qui ne peut pas être analysé est refusé.",
      "Les justificatifs sont stockés chiffrés.",
      "Chaque personne peut télécharger toutes ses données personnelles et fermer son compte elle-même.",
    ],
  },
  {
    title: "Intégrations",
    items: [
      "Clés d'API aux permissions choisies une à une, jamais plus larges que celles de leur créateur, avec date d'expiration et révocation immédiate.",
      "Notifications (webhooks) envoyées en HTTPS et signées ; les adresses de réseaux internes sont refusées ; après des échecs répétés, l'envoi est désactivé automatiquement.",
    ],
  },
] as const;

export default function SecurityPage() {
  return (
    <div data-theme="signature" className="bg-canvas text-ink">
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-6 py-16 lg:py-20">
        <p className="k-eyebrow text-gold-ink">Sécurité</p>
        <h1 className="mt-3 font-display text-4xl leading-tight font-medium tracking-tight text-navy">Détails techniques</h1>
        <p className="mt-4 leading-relaxed text-muted">
          Cette page s&apos;adresse à votre équipe informatique ou à votre auditeur. Elle détaille les mécanismes résumés sur la{" "}
          <Link href="/#securite" className="text-forest underline underline-offset-2">page d&apos;accueil</Link>. Elle ne décrit que ce qui est en place aujourd&apos;hui.
        </p>
        <div className="mt-12 flex flex-col gap-10">
          {GROUPS.map((g) => (
            <section key={g.title} aria-labelledby={`g-${g.title}`}>
              <h2 id={`g-${g.title}`} className="border-b border-ink/80 pb-2 text-lg font-semibold text-navy">{g.title}</h2>
              <ul className="divide-y divide-line">
                {g.items.map((t) => <li key={t} className="py-3 text-sm leading-relaxed text-ink">{t}</li>)}
              </ul>
            </section>
          ))}
        </div>
        <p className="mt-12 border-t border-line pt-6 text-sm text-muted">
          Une question de sécurité ? Écrivez-nous depuis l&apos;espace Aide de votre compte.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
