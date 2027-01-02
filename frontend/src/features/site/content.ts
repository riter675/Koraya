/** Texts of the public site that more than one page uses, or that a page lists. Every claim here describes the product as built. */
export const MARKS = [
  { kind: "imported", title: "Importé", short: "lu dans un relevé.", text: "Lu dans un relevé de banque ou de mobile money déposé par votre entreprise." },
  { kind: "declared", title: "Déclaré", short: "noté par une personne.", text: "Saisi par une personne. KORAYA le note tel quel, sans le vérifier." },
  { kind: "estimated", title: "Estimé", short: "calculé, jamais certifié.", text: "Calculé à partir de ce qui précède. Ce n’est jamais un solde certifié." },
] as const;

export const NOT_DONE = [
  "N’exécute aucun paiement et ne détient aucun fonds.",
  "Ne se connecte pas à votre banque : vous importez vos relevés.",
  "N’affiche pas de solde en Entreprise : des flux importés, nommés comme tels.",
  "Ne convertit ni n’additionne des devises différentes.",
] as const;

export const CONTROLS = [
  { title: "Sessions protégées", text: "Jetons conservés côté serveur, cookies HttpOnly, protection CSRF, double authentification." },
  { title: "Sept rôles", text: "De Propriétaire à Lecteur. Un auteur ne valide pas sa propre dépense." },
  { title: "Journal d’audit", text: "Écrit en ajout seul : l’application ne peut ni modifier ni effacer un événement." },
  { title: "Clés d’API limitées", text: "Permissions choisies une à une, révocables à tout moment." },
  { title: "Webhooks signés", text: "Envois HTTPS signés, adresses internes refusées, tentatives répétées puis arrêt." },
  { title: "Vos données", text: "Export complet de vos données personnelles et fermeture de compte en libre-service." },
] as const;

export interface SiteLink { href: string; label: string }

/** Header, large screens. Transparency is reached from the menu, the footer and the pages that quote it. */
export const HEADER_LINKS: readonly SiteLink[] = [
  { href: "/personnel", label: "Personnel" },
  { href: "/entreprise", label: "Entreprise" },
  { href: "/fonctionnalites", label: "Fonctionnalités" },
  { href: "/securite", label: "Sécurité" },
];

export const MENU_LINKS: readonly SiteLink[] = [
  ...HEADER_LINKS.slice(0, 3),
  { href: "/transparence", label: "Transparence" },
  HEADER_LINKS[3]!,
];

export const LEGAL_LINKS: readonly SiteLink[] = [
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/conditions", label: "Conditions générales" },
];

export const FOOTER_GROUPS: readonly { title: string; links: readonly SiteLink[] }[] = [
  { title: "Produits", links: HEADER_LINKS.slice(0, 3) },
  { title: "Confiance", links: MENU_LINKS.slice(3) },
  { title: "Compte", links: [{ href: "/login", label: "Se connecter" }, { href: "/register", label: "Créer un compte" }] },
  { title: "Informations légales", links: LEGAL_LINKS },
];
