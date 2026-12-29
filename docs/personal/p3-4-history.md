# KORAYA Personnel — lot P3.4 : Historique et opération

Statut : **développé et testé localement** le 14 décembre 2026, sur `feature/personal-web`, en commit local. Rien n'est
poussé, fusionné ni déployé. Ce lot reste **à valider** par le porteur du projet.

Le lot suit la ligne P3.4 de `p3-scope.md` : recherche, filtres par compte et par type, et le détail d'une opération :
- importée : corriger, exclure avec motif ;
- déclarée : modifier avec historique et `If-Match` ;
- jambe de virement : délier ;
- exclue : réintégrer.

## Ce qui a été construit

| Écran | Route | Endpoints (tous existants, aucun changement de backend) |
|---|---|---|
| Historique | `/app/personnel/historique` | `GET /transactions` (`q`, `accountId`, `direction`, `excluded`, `cancelled`, `page`, `size=50`), `GET /accounts`, `GET /transfers` |
| Opération | `/app/personnel/operations/[id]` | `GET /transactions/{id}` (opération + historique des modifications), `PATCH …/declared`, `PUT` et `DELETE …/exclusion`, `POST …/corrections`, `DELETE /transfers/{id}` |

**Entrées.**
- Chaque ligne d'opération ouvre sa page : Accueil, page d'un compte, Historique. La ligne entière est un lien, sans
  chevron, car à 360 px un long montant occupe déjà la largeur (voir UX-1).
- « Tout l'historique » sous « Récemment », sur l'accueil.
- « Rechercher dans l'historique de ce compte » sur la page d'un compte. Elle remplace la note « l'historique complet
  arrive avec le lot P3.4 ».

**Historique.**
- Recherche libre (envoyée après 300 ms de pause, ou avec Entrée), compte, sens (Tout / Sorties / Entrées) et état
  (Toutes / Comptées / Exclues / Annulées).
- Les filtres sont gardés dans l'URL, avec des paramètres français validés (`q`, `compte`, `sens`, `etat`). Le retour
  depuis une opération retrouve donc la même liste. Une valeur malformée est ignorée, jamais envoyée.
- Le nombre affiché est le `totalItems` du backend. « Voir plus » charge la page suivante.
- Les deux jambes d'un virement sont listées, chacune dans son compte : ici, une ligne est une ligne.

**Opération.**
- En-tête : nature, montant signé (barré s'il ne compte pas), date, compte. Viennent ensuite la catégorie, le sens,
  l'origine (numéro de ligne du fichier pour une ligne importée), la référence et la date d'enregistrement.
- État dit en clair, avec le motif gardé par le backend : annulée, exclue, remplacée par une correction (lien), ou
  correction d'une ligne importée (lien vers la ligne d'origine).
- Pour un virement, le virement du backend : depuis, vers, frais, chaque côté menant à sa propre opération.
- Historique des modifications du backend. Un montant y est formaté depuis le texte exact, donc sans perte au-delà de
  2⁵³.

## Règles respectées (backend inchangé)

Les actions proposées suivent exactement les refus du backend (`DeclaredTransactionService`, `TransferService`). Le
backend reste juge : son refus est affiché en français, avec le code et la référence de trace.

| Opération | Proposé | Non proposé (et dit pourquoi) |
|---|---|---|
| déclarée, comptée, hors virement | Modifier, Exclure | — |
| déclarée, jambe de virement | Modifier (sans changer le sens), Délier | Exclure : déliez d'abord |
| importée, comptée, hors virement | Corriger, Exclure | Modifier : une ligne importée ne change jamais |
| importée, jambe de virement | Délier | Corriger, Exclure : déliez d'abord |
| exclue | Réintégrer | Réintégrer, quand une correction active la remplace : excluez d'abord la correction |
| annulée | rien | elle ne change plus (D1) |

Points clés :
- **`If-Match`** : chaque modification envoie la version lue avec l'opération. Un changement fait ailleurs entre-temps
  est refusé (409 `CONCURRENT_MODIFICATION`), affiché comme un conflit, jamais écrasé.
- **Motifs** : obligatoires (3 à 500 caractères) pour corriger et exclure, facultatifs pour modifier et réintégrer,
  comme le backend.
- **Modifier** n'envoie que les champs changés. Si rien n'a changé, rien n'est envoyé.
- **Montants saisis** : le champ texte passe par `entryToMinor` (entiers exacts) puis `toApiMinor`, qui refuse au-delà
  de 10¹⁵ au lieu d'arrondir.
  - Une ligne importée plus grande que la limite de saisie (jusqu'à 2⁵³ − 1) est préremplie avec sa valeur exacte.
  - Le formulaire affiche alors « Ce montant dépasse la limite de saisie » et n'envoie rien.
- **Aucun calcul côté client** (amendement 3). Après chaque changement, toutes les valeurs de l'espace sont relues au
  backend.
- **Isolation** : tout passe par `personalApi`, client réservé à Personnel, et par l'espace résolu côté serveur. Aucun
  écran ni style Entreprise n'est touché ; le thème reste cloisonné sous `[data-space="personal"]`.

## Décisions prises dans le lot

1. **Saisie du montant au clavier du téléphone** (`inputMode="decimal"`) dans les formulaires de modification, et non
   le pavé numérique de la feuille « Ajouter ». On corrige une valeur existante, qu'il faut voir et retoucher ; le pavé
   sert à saisir vite une nouvelle opération. La conversion reste la même, exacte.
2. **Filtre « type » = sens de l'argent** (sorties / entrées), car c'est ce que le backend sait filtrer (`direction`).
   Le backend n'a pas de filtre « virement ». Filtrer côté client la page reçue rendrait le total faux ; ce n'est donc
   pas fait, et la page le dit : un virement apparaît du côté de son sens.
3. **Pas de chevron** sur les lignes (voir plus haut).
4. **Hors lot**, bien que le backend les permette :
   - annuler une opération déclarée depuis sa page ;
   - remplacer un virement (`POST /transfers/{id}/replacement`) ;
   - relier deux opérations existantes en virement (`POST /transfers/links`) ;
   - changer la catégorie.
   Ils ne figurent pas dans la ligne P3.4 du cadrage ; à décider pour un lot suivant.

## Tests exécutés (14 décembre 2026)

| Commande | Résultat |
|---|---|
| `npm run check` (lint, typecheck, Vitest) | 0 erreur (2 avertissements préexistants : `eslint.config.mjs`, `postcss.config.mjs`), **Vitest 160/160** sur 22 fichiers (133 avant le lot) |
| `npm run build` | OK, routes `/app/personnel/historique` et `/app/personnel/operations/[id]` |
| `npx playwright test` (toute la suite, Entreprise comprise) | **35/35** en 3,3 min (33 avant le lot, dont le test des montants au-delà de 2⁵³, toujours vert) |
| Tests backend | non relancés : aucun fichier du backend n'est modifié par ce lot |

Nouveaux tests :
- `history.test.ts` (9) :
  - filtres ⇄ URL ⇄ paramètres du backend ;
  - valeurs malformées ignorées ;
  - montants exacts au-delà de 2⁵³ dans les champs.
- `screens/OperationDetail.test.tsx` (13), sur une API simulée :
  - `PATCH` des seuls champs changés avec `If-Match` ;
  - « rien n'a changé » sans envoi ;
  - conflit 409 ;
  - exclusion avec motif obligatoire ;
  - correction avec `If-Match` et motif ;
  - correction refusée au-delà de la limite de saisie, sans envoi ;
  - opération annulée : aucune action ;
  - ligne remplacée par sa correction : pas de réintégration ;
  - refus `CORRECTED_ROW_INCLUDED` affiché ;
  - déliaison ;
  - identifiant malformé sans appel ;
  - historique des modifications, montant au-delà de 2⁵³ exact.
- `screens/History.test.tsx` (5) :
  - chaque filtre envoyé au backend et gardé dans l'URL ;
  - recherche après la pause de frappe ;
  - total et « Voir plus » ;
  - état vide filtré ;
  - lignes liées à leur page.
- e2e `personal.spec.ts`, « historique et opération (P3.4) » (2), sur la pile locale et un registre fictif créé pour
  le test :
  - 18 opérations ;
  - filtres « exclues », recherche « taxi », état vide puis effacement ;
  - correction d'une ligne importée : l'estimation Mobile money passe de 64 850 à 64 350 FCFA, lue au backend ;
  - modification d'une opération déclarée, avec historique : Espèces passe de 18 500 à 18 000 FCFA ;
  - exclusion puis réintégration : 21 500 puis 18 000 FCFA ;
  - déliaison d'un virement : les entrées du mois passent à 320 000 FCFA ;
  - axe (clair et sombre) ;
  - aucun débordement à 360, 393 et 412 px ;
  - identifiant inconnu ou malformé.

Défaut trouvé par l'e2e et corrigé : après « Délier », le formulaire disparaissait avant d'avoir pu se refermer, car
l'opération relue n'avait plus de virement. L'écran restait alors sans aucune action. Le virement est maintenant gardé
le temps de la déliaison. Le test unitaire de déliaison vérifie l'état final, mais il ne reproduit pas cet ordre
d'événements dans jsdom : c'est l'e2e qui couvre cette régression.

## Limites connues

- Recherche : celle du backend (texte du libellé et des références, insensible à la casse). Il n'y a pas de recherche
  par montant ni par date dans l'interface ; le backend les accepte (`minAmount`, `from`…) et un lot ultérieur pourra
  les ajouter.
- La pagination par décalage peut montrer une ligne en double, ou en sauter une, si des opérations sont ajoutées entre
  deux « Voir plus ». Les doublons sont retirés à l'affichage ; un saut reste possible jusqu'au rechargement.
- La date affichée dans l'historique des modifications est l'heure de Lomé. Aucun nom d'auteur n'est montré : un
  espace personnel n'a qu'une personne.
- Ce qui n'a pas été vérifié :
  - un vrai téléphone, VoiceOver ou TalkBack ;
  - le texte à 200 % ;
  - une vraie panne du backend (seuls les refus et le conflit sont simulés en test unitaire ; l'e2e passe par le vrai
    backend local).
- UX-1 (coupure des très longs montants à 360 px) : non traité ici, consigné dans `ux-refinement-backlog.md`.
