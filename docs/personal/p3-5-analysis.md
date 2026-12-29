# KORAYA Personnel — lot P3.5 : Analyse

Statut : **développé et testé localement** le 14 décembre 2026, sur `feature/personal-web`, en commit local. Rien n'est
poussé, fusionné ni déployé. Ce lot reste **à valider** par le porteur du projet.

Le lot suit la ligne P3.5 de `p3-scope.md` et la décision D2 (`p3-decisions.md`). Il comprend :
- six mois ;
- les catégories, jusqu'aux opérations ;
- les flux d'un compte vers ses catégories ;
- les jours, en calendrier ;
- plusieurs devises affichées séparément.

## Ce qui a été construit

Route `/app/personnel/analyse?mois=AAAA-MM`. Le mois est validé : un mois malformé ou futur retombe sur le mois en
cours, à Lomé. Le backend n'est pas modifié.

| Bloc | Source (backend) | Ce que l'écran fait |
|---|---|---|
| Choix du mois | — | mois précédent et suivant ; pas de mois futur |
| Carte du mois (bandeau forêt) | `GET /personal-overview?from&to` | la même carte que l'accueil : net, entrées, dépenses, frais ; autres devises à part |
| Six mois | `GET /personal-analytics` sur 6 mois, **un seul appel** (`byMonth`) | entrées et dépenses côte à côte par mois ; mois en cours marqué « * » ; un mois ouvre son analyse ; tableau « Voir en tableau » |
| Catégories | `personal-analytics` du mois (`byCategory`, `expensesMinor`, `incomeMinor`, `transferFeesMinor`) | Dépenses / Entrées ; 6 premières puis « Voir les N catégories » ; frais de virement à part ; chaque catégorie ouvre ses opérations du mois |
| Flux | `byAccount`, `byAccountCategory` | par compte : ses totaux du backend, puis « Où part l'argent » et « D'où vient l'argent » ; filtre par compte ; chaque ligne ouvre ses opérations |
| Jours | `byDay` | calendrier du lundi au dimanche, teinté par les dépenses du jour ; un jour montre ses montants et ouvre ses opérations ; jours à venir désactivés ; « Voir en liste » |
| Devises | `byCurrency` | une devise à la fois (sélecteur dès qu'il y en a deux) ; jamais additionnées |

**Historique.** Il accepte maintenant deux nouveaux filtres, posés depuis l'analyse :
- la catégorie (`categorie=<id>` ou `sans`) ;
- la période (`du`, `au`).
Ils s'affichent en puces amovibles. Le backend les applique (`categoryId`, `uncategorized`, `from`, `to`).

## Exigences tenues

1. **Règles métier et isolation.** Aucun fichier du backend n'est modifié. Tout passe par `personalApi` et l'espace
   résolu côté serveur. Les styles restent sous `[data-space="personal"]`. Aucun écran Entreprise n'est touché.
2. **Montants exacts.** Tout montant affiché est formaté depuis la valeur du backend, nombre ou chaîne décimale au-delà
   de 2⁵³ (le test d'une catégorie à 18 014 398 509 481 982 FCFA garde tous ses chiffres).
3. **Aucun calcul financier côté client.**
   - L'écran n'additionne, ne soustrait et ne regroupe aucun montant. Les totaux (« Dépenses du mois », totaux d'un
     compte, montants d'un jour) sont ceux du backend.
   - La géométrie est le seul calcul : la longueur d'une barre et la teinte d'un jour, comme rapport de deux montants
     du backend. Ce rapport est calculé en BigInt, au dix-millième, puis converti en fraction pour le dessin. Il n'est
     jamais affiché comme un montant.
   - Le test d'écran le vérifie avec un jeu volontairement incohérent : les catégories valent 3 000 FCFA, le total
     9 999 FCFA. L'écran affiche bien 9 999 FCFA, et un test de mutation qui additionnait les lignes est détecté.
4. **Tests existants** : tous verts (voir plus bas).
5. **Limites connues** : reportées ci-dessous, avec celles de P3.4.

## Décisions prises dans le lot

1. **Six mois en un appel** (`byMonth`), comme le prévoit D2, et non un appel par mois comme l'ancienne ligne
   d'inventaire de `screens.md`. Le net mensuel n'est pas affiché dans la bande des six mois, car `byMonth` ne le donne
   pas et le calculer serait un calcul côté client. Le net du mois choisi vient de `personal-overview`.
2. **Pas de ligne « Autres »** après les 6 premières catégories (`components.md` la prévoyait). Elle demanderait
   d'additionner les catégories restantes côté client. À la place, « Voir les N catégories » déplie la liste complète.
3. **Pas de diagramme de Sankey** pour les flux. À 360 px, il serait illisible et difficile à rendre accessible. Les
   flux sont des listes par compte, avec des barres d'une seule teinte.
4. **Calendrier teinté par les dépenses seules.** `byDay` donne les frais à part ; les additionner pour la teinte
   serait un calcul. Les frais d'un jour sont affichés quand on le touche, et la page le dit. Tout jour avec une
   dépense non nulle est au moins au niveau 1 : le test unitaire a trouvé qu'une toute petite dépense devenait
   invisible.
5. **Couleurs.**
   - Clair : la paire Entreprise `#1A73A8` / `#A2487F`, validée sur `#FFFDF8` avec `validate_palette.js` (dataviz) :
     tous les contrôles passent, écart daltonien ΔE 8,3.
   - Sombre : la paire Entreprise `#7CB8DE` / `#D98BB9` **échoue** sur `#142B37` (luminosité, chroma, ΔE 5,5). Nouvelle
     paire `#3D8FCF` / `#C95F9E` : tous les contrôles passent, ΔE 9,1.
   - Les catégories et les flux utilisent une seule teinte, `action`. Le calendrier utilise une échelle à une teinte
     (`action` mêlée à la surface, 4 niveaux).
   - Une légende et un tableau (ou une liste) existent toujours, pour que la couleur ne soit jamais le seul moyen de
     lire.
6. **Mois en cours** : marqué « * », avec une note. Les barres ne sont pas atténuées, car leur contraste tomberait sous
   3:1 (WCAG 1.4.11).
7. **Géométrie en SVG**, par attributs (`width`, `height`). Il n'y a aucun style en ligne, donc la CSP est inchangée.
8. **Nom accessible des mois** : il commence par le texte visible (« juil. 2026 : entrées … »), car axe signalait un
   écart au critère WCAG 2.5.3.

## Tests exécutés (14 décembre 2026)

| Commande | Résultat |
|---|---|
| `npm run check` | 0 erreur (2 avertissements préexistants), **Vitest 179/179** sur 24 fichiers (160 avant le lot) |
| `npm run build` | OK |
| `npx playwright test` (suite complète, Entreprise comprise) | **36/36** en 3,2 min (35 avant le lot ; P3.4 et le test au-delà de 2⁵³ toujours verts) |
| Tests backend | non relancés : aucun fichier du backend n'est modifié par ce lot |

Nouveaux tests :
- `analysis.test.ts` (7) :
  - mois depuis l'URL (malformé, futur) ;
  - mois en cours arrêté à aujourd'hui ;
  - six mois à cheval sur deux années ;
  - calendrier de décembre 2026 ;
  - plus grand montant et rapport exact au-delà de 2⁵³ ;
  - niveaux de teinte.
- `history.test.ts` (+3) : catégorie, « sans » et période, lus, écrits et envoyés ; valeurs malformées et période
  inversée ignorées.
- `screens/Analysis.test.tsx` (9) :
  - un appel pour le mois et un pour les six mois ;
  - totaux du backend affichés tels quels, sans somme ;
  - liens vers l'historique ;
  - tableau des six mois ;
  - devises séparées ;
  - montant au-delà de 2⁵³ ;
  - mois vide ;
  - flux d'un compte ;
  - calendrier (teintes, petite dépense, jour ouvert) ;
  - jours à venir désactivés.
- e2e `personal.spec.ts`, « Analyse (P3.5) », sur le registre fictif P2 (lecture seule) :
  - net 188 850 FCFA ; dépenses 95 650 FCFA et 500 FCFA de frais ;
  - les 6 catégories du registre, dans l'ordre du backend ;
  - axe en clair et en sombre sur les trois vues ;
  - aucun débordement à 360, 393 et 412 px ;
  - Alimentation → 4 opérations dans l'historique ;
  - Flux de la banque ;
  - le jour du loyer est le plus foncé et ouvre l'opération « Loyer décembre ».

## Limites connues (à reprendre en finition)

- **P3.4, toujours ouvertes.** La pagination par décalage peut sauter une ligne si des opérations sont ajoutées entre
  deux « Voir plus ». Ne sont toujours pas vérifiés : un vrai téléphone, VoiceOver ou TalkBack, le texte à 200 % et une
  vraie panne du backend.
- **UX-1** (coupure des très longs montants à 360 px), consignée dans `ux-refinement-backlog.md`.
- Les cases du calendrier font environ 40 px à 360 px de large. C'est au-dessus du minimum WCAG 2.2 (24 px), mais
  sous les 44 px recommandés sur mobile.
- Les barres des six mois n'ont pas d'infobulle au survol : le nom accessible, le tableau et la carte du mois donnent
  les valeurs. À évaluer en finition.
- `byMonth` ne liste que les mois qui ont de l'argent. Un mois absent est montré à 0, ce que dit le backend.
- Les jours à venir dépendent de la date du jour. L'e2e ne les vérifie pas (il tournerait faux après le 14 décembre) ;
  le test unitaire les vérifie avec une date fixée.
- Aucun nouvel endpoint : pas de recherche d'opérations par montant depuis l'analyse, ni de vue sur plusieurs mois
  par catégorie.
