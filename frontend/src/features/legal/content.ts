/**
 * Legal texts of the trial period. They are DRAFTS: a lawyer has not approved them, and what is still unknown is listed
 * in `missing` instead of being filled in. Nothing here is presented as accepted by the user. Replace them with the
 * approved texts before the commercial opening.
 */
export type LegalBlock = string | { list: readonly string[] } | { head: readonly string[]; rows: readonly (readonly string[])[] };
export interface LegalText {
  title: string;
  description: string;
  sections: readonly { title: string; blocks: readonly LegalBlock[] }[];
  missing: readonly string[];
}

export const LEGAL_DRAFT_DATE = "30 décembre 2026";
const CONTACT = "Répondez à l’e-mail de confirmation reçu à votre inscription, ou ouvrez le centre d’aide dans KORAYA Entreprise.";

export const NOTICE: LegalText = {
  title: "Mentions légales",
  description: "Éditeur, hébergement et nature du service KORAYA pendant la version d’essai.",
  sections: [
    { title: "Éditeur et directeur de la publication", blocks: ["Komlan DJADOU, France."] },
    { title: "Hébergement", blocks: ["Pendant la version d’essai, KORAYA fonctionne sur un ordinateur de l’éditeur. Tailscale achemine les connexions chiffrées. L’hébergeur définitif sera indiqué ici avant l’ouverture."] },
    { title: "Nature du service", blocks: [
      "KORAYA est un outil de suivi financier. Il enregistre des informations importées ou déclarées par ses utilisateurs, et calcule des estimations à partir d’elles.",
      "KORAYA n’exécute aucun paiement, ne détient aucun fonds et ne se connecte pas à votre banque. Un solde estimé n’est jamais un solde certifié par une banque ou un opérateur.",
      "Les écrans montrés sur le site public contiennent des données fictives.",
    ] },
    { title: "Propriété intellectuelle", blocks: ["Les photographies sont utilisées sous licence. Les personnes représentées ne sont pas présentées comme des clientes de KORAYA."] },
    { title: "Droit de réponse et signalement", blocks: ["Toute personne nommée ou désignée sur ce site dispose d’un droit de réponse."] },
    { title: "Contact", blocks: [CONTACT, "Ne nous envoyez jamais votre mot de passe, un code reçu par SMS ou votre code secret bancaire ou mobile money. KORAYA ne vous les demandera pas."] },
    { title: "Droit applicable", blocks: ["KORAYA s’adresse d’abord à des utilisateurs au Togo. Ce site est soumis au droit togolais, sans écarter les règles obligatoires d’un autre pays lorsqu’elles s’appliquent."] },
  ],
  missing: ["L’adresse postale, le téléphone et l’adresse e-mail de contact de l’éditeur", "Le numéro d’immatriculation, s’il y en a un", "Le représentant au Togo", "Le nom, l’adresse et le téléphone de l’hébergeur définitif"],
};

export const PRIVACY: LegalText = {
  title: "Confidentialité",
  description: "Les données que KORAYA utilise, pourquoi, combien de temps, et vos droits.",
  sections: [
    { title: "En bref", blocks: [{ list: [
      "Nous utilisons vos données pour faire fonctionner KORAYA et le protéger.",
      "Nous ne les vendons pas, et KORAYA ne contient ni publicité ni outil de mesure d’audience tiers. Nous ne comptons les étapes que vous terminez que si vous l’acceptez.",
      "Vous pouvez télécharger vos données et fermer votre compte vous-même.",
    ] }] },
    { title: "Qui est responsable de vos données", blocks: [
      "Komlan DJADOU est responsable des données de votre compte et de votre espace Personnel.",
      "Dans un espace Entreprise, l’organisation qui utilise KORAYA est responsable de ses écritures, relevés, fournisseurs et justificatifs. Nous les traitons pour son compte. Pour ces données, adressez-vous d’abord à elle.",
      "Le texte de référence est la loi togolaise n° 2019-014 du 29 octobre 2019 relative à la protection des données à caractère personnel. Le responsable résidant en France, le règlement européen (RGPD) devrait s’y ajouter.",
    ] },
    { title: "Quelles données, et pourquoi", blocks: [
      { head: ["Données", "Utilisation"], rows: [
        ["Prénom, nom, adresse e-mail, mot de passe", "Créer votre compte et vous connecter. Le mot de passe n’est conservé que sous forme d’empreinte."],
        ["Téléphone (facultatif)", "Compléter votre profil."],
        ["Double authentification, si vous l’activez", "Vérifier votre identité à la connexion."],
        ["Adresse IP, navigateur, dates de connexion, journal des actions", "Protéger les comptes, détecter les abus, prouver qui a fait quoi."],
        ["Comptes, opérations, virements notés et soldes déclarés dans Personnel", "Afficher votre suivi et calculer vos estimations."],
        ["Relevés, dépenses, fournisseurs et justificatifs dans Entreprise", "Fournir le service à l’organisation, sur ses instructions."],
        ["Messages envoyés depuis le centre d’aide", "Vous répondre et suivre votre demande."],
        ["Rappels, vos choix de rappels, revues du mois et réponses « utile / pas utile »", "Vous rappeler ce que vous avez demandé et améliorer les écrans."],
        ["Étapes terminées (par exemple « relevé importé »), seulement avec votre accord", "Comprendre ce qui aide et ce qui bloque. Sans montant, libellé, catégorie ni nom ; votre identifiant est remplacé par un code. Ces données restent chez nous."],
      ] },
      "Nous ne demandons ni pièce d’identité, ni date de naissance, ni code de carte ou de mobile money. N’inscrivez pas d’informations sensibles (santé, religion, opinions) dans les libellés et les messages.",
      "Aucune décision produisant des effets juridiques pour vous n’est prise par un traitement automatisé.",
    ] },
    { title: "Qui peut les recevoir", blocks: [{ list: [
      "Dans Entreprise : les membres de votre organisation, selon leur rôle.",
      "Dans Personnel : aucun autre utilisateur de KORAYA.",
      "Les personnes chargées du fonctionnement et de l’assistance de KORAYA, dans la limite de leur mission.",
      "Nos prestataires techniques : Google (Gmail) pour l’envoi des e-mails et la réception des demandes d’aide ; Tailscale pour l’acheminement chiffré des connexions ; Backblaze (centre de données dans l’Union européenne) pour les sauvegardes, chiffrées avant leur envoi.",
      "Les services que votre organisation choisit de relier à KORAYA.",
      "Les autorités, lorsque la loi l’exige.",
    ] }] },
    { title: "Transferts hors du Togo", blocks: ["Le responsable réside en France, et les prestataires cités ci-dessus traitent des données hors du Togo."] },
    { title: "Combien de temps", blocks: [{ head: ["Données", "Durée"], rows: [
      ["Compte et espace Personnel", "Jusqu’à la fermeture du compte"],
      ["Sessions (adresse IP, navigateur)", "90 jours après leur fin, ou jusqu’à la fermeture du compte"],
      ["Liens et codes à usage unique", "7 jours après expiration"],
      ["Fichiers d’import rejetés ou en échec", "90 jours"],
      ["Demandes d’aide dans KORAYA", "Jusqu’à la fermeture du compte"],
      ["Rappels", "180 jours"],
      ["Étapes terminées, avec votre accord", "13 mois, ou jusqu’à votre refus ou la fermeture du compte"],
      ["Sauvegardes chiffrées, journaux et écritures d’une organisation", "Durée à fixer avant l’ouverture"],
    ] }] },
    { title: "Si vous fermez votre compte", blocks: [
      "Votre espace Personnel est effacé. Votre nom, votre e-mail, votre téléphone et vos sessions sont supprimés ou remplacés par des valeurs neutres. Les écritures créées dans une organisation lui restent. Le journal d’audit conserve l’identifiant interne de l’ancien compte et les adresses IP déjà enregistrées. Les sauvegardes déjà faites gardent vos données jusqu’à leur remplacement.",
      "Si vous êtes le seul propriétaire d’une organisation, vous devez d’abord en transférer la propriété. Si personne ne peut la reprendre, écrivez-nous.",
    ] },
    { title: "Vos droits", blocks: [
      { list: [
        "Accès et copie : téléchargez vos données depuis votre compte, dans un fichier JSON réutilisable.",
        "Rectification : dans KORAYA Entreprise, modifiez votre nom et votre téléphone depuis « Mon compte ». Depuis KORAYA Personnel, ou pour votre adresse e-mail, écrivez-nous.",
        "Suppression : fermez votre compte depuis vos réglages.",
        "Mesure d’utilisation : acceptez ou refusez depuis votre compte ou votre profil. Un refus efface ce qui a été compté.",
        "Opposition et limitation : écrivez-nous en indiquant votre motif.",
        "Après un décès : les ayants droit peuvent demander la mise à jour des données.",
      ] },
      `Pour nous écrire : ${CONTACT.charAt(0).toLowerCase()}${CONTACT.slice(1)} Nous pouvons vérifier votre identité. Nous répondons dans un délai d’un mois.`,
      "Vous pouvez aussi saisir l’Instance de protection des données à caractère personnel (IPDCP) au Togo, ou la CNIL en France, sur cnil.fr.",
    ] },
    { title: "Cookies", blocks: [
      "KORAYA n’utilise que des cookies de fonctionnement.",
      { head: ["Cookie", "Rôle et durée"], rows: [
        ["koraya-session", "Vous garder connecté : 14 jours au plus ; la session se ferme après 60 minutes sans activité"],
        ["koraya-mfa", "Terminer une connexion avec double authentification : 5 minutes au plus"],
        ["koraya-theme, koraya-personal-theme", "Retenir l’apparence choisie : 1 an"],
        ["koraya-tour", "Retenir que la visite guidée a été vue : 1 an"],
      ] },
    ] },
    { title: "Sécurité", blocks: ["Les échanges avec KORAYA sont chiffrés. Les secrets de double authentification et les justificatifs de dépense sont chiffrés dans la base. Les données de chaque organisation sont séparées, et les actions importantes sont inscrites dans un journal. Aucun système n’est infaillible : signalez-nous tout problème."] },
  ],
  missing: ["L’adresse dédiée aux données personnelles et le représentant au Togo", "Les formalités auprès de l’IPDCP", "Le fondement juridique retenu pour chaque traitement", "Les garanties encadrant les transferts vers chaque prestataire", "Les durées de conservation des sauvegardes, des journaux et des écritures"],
};

export const TERMS: LegalText = {
  title: "Conditions générales",
  description: "Ce que KORAYA propose, ce qu’il ne fait pas, et les règles d’utilisation prévues.",
  sections: [
    { title: "L’essentiel", blocks: [{ list: [
      "KORAYA vous aide à suivre votre argent. Il ne le détient pas et ne le déplace pas.",
      "Un montant déclaré n’est pas vérifié. Un solde estimé n’est pas un solde bancaire certifié.",
      "Vous pouvez exporter vos données. Vous pouvez arrêter quand vous le voulez.",
    ] }] },
    { title: "1. Qui propose KORAYA", blocks: ["KORAYA est proposé par Komlan DJADOU, France. « Nous » désigne Komlan DJADOU ; « vous » désigne la personne ou l’organisation qui utilise KORAYA."] },
    { title: "2. Le service", blocks: [
      { list: [
        "KORAYA Personnel : noter ses comptes, ses entrées, ses dépenses et ses virements, déclarer un solde et suivre une estimation.",
        "KORAYA Entreprise : importer des relevés aux formats CSV et XLSX, suivre les dépenses et les budgets, rapprocher des opérations, attribuer des rôles et exporter des rapports.",
      ] },
      "Pour utiliser KORAYA, il faut un accès à Internet et un navigateur récent.",
    ] },
    { title: "3. Ce que KORAYA ne fait pas", blocks: [{ list: [
      "KORAYA n’est ni une banque, ni un service de paiement, ni un émetteur de monnaie électronique.",
      "Il n’exécute aucun paiement, ne détient aucun fonds et ne se connecte pas à votre banque ou à votre opérateur. Un « virement » noté dans KORAYA ne déplace pas d’argent.",
      "Il ne donne pas de conseil financier, fiscal ou comptable, et ne remplace pas votre comptabilité légale.",
    ] }] },
    { title: "4. Comprendre les montants", blocks: [
      { list: [
        "Importé : lu dans un relevé que votre organisation a déposé.",
        "Déclaré : saisi par une personne. KORAYA l’enregistre sans le vérifier.",
        "Estimé : calculé à partir des montants précédents. Il dépend de leur exactitude.",
      ] },
      "Avant une décision importante, vérifiez le montant auprès de votre banque ou de votre opérateur.",
    ] },
    { title: "5. Créer un compte", blocks: [
      "Vous remplissez le formulaire, puis vous confirmez votre adresse avec le lien reçu par e-mail. Vous devez avoir l’âge légal pour conclure un contrat. Si vous créez un compte pour une organisation, vous confirmez pouvoir agir en son nom.",
      "Pendant la version d’essai, nous ne vous demandons pas d’accepter ce projet. Le texte définitif vous sera présenté avant l’ouverture, et vous pourrez l’accepter ou fermer votre compte.",
    ] },
    { title: "6. Protéger votre compte", blocks: ["Donnez des informations exactes, gardez votre mot de passe secret et prévenez-nous vite si vous pensez que quelqu’un d’autre utilise votre compte. Nous vous conseillons la double authentification. Nous ne vous demanderons jamais votre mot de passe, ni un code bancaire ou mobile money."] },
    { title: "7. Utiliser KORAYA correctement", blocks: ["Vous vous engagez à ne pas :", { list: [
      "enregistrer des données que vous n’avez pas le droit d’utiliser ;",
      "utiliser KORAYA pour une activité illégale ou pour tromper quelqu’un sur l’état d’un compte ;",
      "tenter d’accéder aux données d’autrui, perturber le service ou y déposer un fichier malveillant.",
    ] }] },
    { title: "8. Prix", blocks: [
      "KORAYA est gratuit : 0 franc CFA, sans frais cachés. Nous ne vous demandons aucun moyen de paiement. Seule votre connexion à Internet reste à votre charge.",
      "Nous pourrons proposer plus tard une offre payante. Vous ne paierez rien sans l’avoir acceptée expressément.",
    ] },
    { title: "9. Vos données", blocks: ["Vos données restent les vôtres. Vous nous autorisez seulement à les traiter pour fournir et protéger le service. La page Confidentialité précise les données utilisées, leur durée de conservation et vos droits."] },
    { title: "10. Arrêter ou suspendre", blocks: [
      "Par vous. Il n’y a pas de durée minimale. Vous pouvez fermer votre compte depuis vos réglages. Exportez d’abord ce que vous voulez garder : la fermeture est définitive et efface votre espace Personnel.",
      "Par nous. Nous pouvons suspendre un compte en cas de risque pour la sécurité, d’usage illégal ou de manquement grave. Nous vous en donnons la raison et vous pouvez la contester, sauf si la loi nous l’interdit. Si nous arrêtons KORAYA, nous vous prévenons à l’avance pour vous laisser exporter vos données.",
    ] },
    { title: "11. Disponibilité et évolution", blocks: ["Des interruptions sont possibles, surtout pendant la version d’essai. Gardez vos relevés et justificatifs d’origine : KORAYA ne doit pas en être la seule copie."] },
    { title: "12. Responsabilité", blocks: ["Nous répondons de la bonne exécution du service, dans les conditions prévues par la loi. Rien dans ces conditions ne vous retire les droits que la loi donne aux consommateurs."] },
    { title: "13. Nom, logo et logiciel", blocks: ["Vous pouvez utiliser KORAYA pour vos besoins ou ceux de votre organisation. Vous ne pouvez pas revendre le service ni utiliser son nom et son logo sans notre accord."] },
    { title: "14. Organisations", blocks: ["Pour les données personnelles qu’elle enregistre dans KORAYA Entreprise, l’organisation est responsable du traitement et nous sommes son sous-traitant. Elle informe les personnes concernées et s’assure qu’elle a le droit d’enregistrer leurs données. Le contrat écrit prévu sur ce point sera proposé avant l’ouverture."] },
    { title: "15. Réclamations et droit applicable", blocks: [`${CONTACT} Nous cherchons une solution amiable. Ces conditions suivent le droit togolais. Vous gardez la protection des règles obligatoires de votre pays de résidence.`] },
  ],
  missing: ["Les coordonnées complètes de l’éditeur et de son représentant au Togo", "Le droit de rétractation : son existence, son délai et ses modalités", "Les délais de préavis et de réponse aux réclamations", "La médiation et le tribunal compétent", "La responsabilité envers les organisations professionnelles"],
};
