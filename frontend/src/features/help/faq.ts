/** Help centre answers. Plain French, short, about what the product really does today. */
export interface FaqItem { q: string; a: string }
export interface FaqGroup { title: string; items: FaqItem[] }

export const FAQ: FaqGroup[] = [
  {
    title: "Premiers pas",
    items: [
      { q: "Par où commencer ?", a: "Créez votre organisation, ajoutez vos comptes dans « Sources et comptes », puis importez un premier relevé bancaire. La vue d'ensemble vous montre ensuite ce qui attend une action de votre part." },
      { q: "Qu'est-ce qu'une organisation ?", a: "C'est votre entreprise dans KORAYA. Ses comptes, transactions, dépenses et membres lui appartiennent. Vous pouvez appartenir à plusieurs organisations et passer de l'une à l'autre depuis le menu de gauche." },
      { q: "Comment inviter un collègue ?", a: "Dans « Membres », cliquez sur « Inviter » et choisissez son rôle. Il reçoit un e-mail valable 7 jours. Le rôle décide de ce qu'il peut voir et faire : un lecteur consulte, un opérateur saisit, un responsable financier approuve." },
    ],
  },
  {
    title: "Imports et rapprochement",
    items: [
      { q: "Quels fichiers puis-je importer ?", a: "Des relevés au format CSV ou XLSX, jusqu'à 10 Mo et 100 000 lignes. Vous indiquez quelles colonnes contiennent la date, le libellé et le montant ; un aperçu vous permet de vérifier avant de lancer l'import." },
      { q: "Dois-je indiquer les colonnes à chaque import ?", a: "Non. Si le fichier a les mêmes colonnes que le dernier import accepté de ce compte, KORAYA les reprend et vous le dit. Vous pouvez toujours les changer avant de lancer l'import." },
      { q: "La revue du mois est-elle une clôture comptable ?", a: "Non. Elle liste ce qu'il reste à regarder pour un mois terminé et note qui l'a revu. Rien n'est verrouillé et vous pouvez la rouvrir." },
      { q: "Mon import a des lignes en erreur, que faire ?", a: "Ouvrez l'import : chaque ligne refusée est listée avec le motif (date illisible, montant invalide, doublon…). Corrigez le fichier puis relancez l'import ; les lignes déjà importées ne sont pas dupliquées." },
      { q: "À quoi sert le rapprochement ?", a: "Il compare votre relevé bancaire avec vos écritures internes et associe les opérations qui se correspondent. Vous validez les propositions, et les écarts restants apparaissent comme exceptions à traiter." },
    ],
  },
  {
    title: "Dépenses et budgets",
    items: [
      { q: "Comment fonctionne l'approbation d'une dépense ?", a: "La personne qui saisit la dépense la soumet ; un responsable l'approuve ou la refuse avec un motif. Une fois approuvée, le paiement est enregistré. Chaque étape est tracée dans le journal d'audit." },
      { q: "Que signifie « Dépassement en attente » sur un budget ?", a: "Les dépenses déjà consommées ne dépassent pas encore le budget, mais en ajoutant celles qui sont soumises ou approuvées sans être payées, il serait dépassé. C'est une alerte pour agir avant le dépassement réel." },
      { q: "Puis-je joindre un justificatif ?", a: "Oui, jusqu'à 5 justificatifs (photo ou PDF) par dépense. Ils sont analysés et chiffrés à l'enregistrement." },
    ],
  },
  {
    title: "Compte et sécurité",
    items: [
      { q: "J'ai oublié mon mot de passe", a: "Sur la page de connexion, cliquez sur « Mot de passe oublié ». Vous recevez un lien valable 30 minutes pour en choisir un nouveau. Vos autres sessions sont alors fermées." },
      { q: "Comment activer la double authentification ?", a: "Dans « Mon compte », section Double authentification, scannez le QR code avec une application comme Google Authenticator, puis saisissez le code affiché. Gardez vos codes de secours hors ligne." },
      { q: "Pourquoi ai-je été déconnecté ?", a: "Par sécurité, une session inactive pendant une heure est fermée. Reconnectez-vous simplement ; vos données ne sont pas touchées." },
      { q: "Comment récupérer ou supprimer mes données ?", a: "Dans « Mon compte », « Télécharger mes données » fournit tout ce que nous détenons sur vous. « Fermer le compte » supprime vos accès et anonymise votre identité ; les écritures des organisations restent à elles." },
    ],
  },
];
