# KORAYA Personnel — lot P3.7 : Finition

Statut : **développé et testé localement** le 15 décembre 2026, sur `feature/personal-web`, en commit local. Rien n'est
poussé, fusionné ni déployé. Ce lot reste **à valider** par le porteur du projet.

Le lot suit la ligne P3.7 de `p3-scope.md` : audit d'accessibilité, budget de performance, revue aux trois tailles,
mouvement réduit et mode sombre. Il a été volontairement **borné** : on mesure, on corrige ce qui relève du code
Personnel, et on liste le reste. Le backend et KORAYA Entreprise ne sont pas modifiés.

## Méthode

Un script de mesure temporaire (Playwright, sans nouvelle dépendance) a parcouru les cinq écrans principaux :
- accueil, comptes, historique, analyse et profil ;
- sur le registre fictif P2 ;
- à 360 px, en local (`next start` et compose).

Il a été lancé avant et après les corrections. Les résultats sont dans le dossier de revue hors dépôt
(`audit-before.json`, puis `audit-after-*.json` et `perf-*.json`). Le script a été retiré ensuite. Ce qui doit
rester vérifié est maintenant un test e2e permanent (plus bas).

## Constats et corrections

| # | Constat (avant) | Correction | Après |
|---|---|---|---|
| A1 | **Focus caché sous la barre d'onglets fixe** sur 4 écrans sur 5 (11 cas, dont des lignes de l'historique). WCAG 2.4.11 (AA) | `scroll-padding-bottom` de la hauteur de la barre sur mobile | 0 cas |
| A2 | **Taille du texte du navigateur ignorée** : toutes les tailles étaient en `px`, donc un réglage à 200 % laissait le titre à 28 px | tailles de texte en `rem` (34 règles, même rendu au réglage par défaut) | le titre passe à 56 px à 200 % |
| A3 | **Défilement horizontal** à 200 % de texte et à 180 px de large (200 % de zoom sur un téléphone de 360 px), sur les 5 écrans. Exemples : bouton « Ajouter », listes déroulantes de l'historique, onglets, lignes du profil, montants de l'historique, légende des six mois. WCAG 1.4.4 et 1.4.10 | colonnes `minmax(0, 1fr)` pour les champs ; retour à la ligne des en-têtes, onglets, segments, lignes d'opération, lignes du profil et légende ; rien ne change tant que tout tient | 0 défilement, 0 texte coupé, aux deux réglages |
| A4 | Le focus était **visible partout** | — | inchangé (vérifié) |
| U1 | **UX-1** : un très long montant se coupait au milieu d'un groupe de chiffres | une ligne libellé / montant passe le montant entier à la ligne suivante, aligné à droite, plutôt que de le couper ; la coupure ne reste qu'en dernier recours (montant plus large que la colonne) | voir « Limites » |
| U2 | Cases du calendrier d'environ 40 px à 360 px | la grille prend 8 px de chaque marge et l'écart passe à 2 px | 44 px au moins |
| P1 | **Décalages de mise en page (CLS)** : analyse 0,107, profil 0,067. Cause : des squelettes plus petits que le contenu (un bloc de 120 px pour une carte du mois de 280 à 330 px, une ligne de 20 px pour une identité de 56 px) | squelettes aux hauteurs mesurées : mois, graphique, comptes, identité | accueil 0,030, analyse 0, profil 0,031, comptes et historique 0 |

## Budget de performance

Aucun budget chiffré n'existait. Je l'ai fixé sur les seuils publiés des Core Web Vitals (« bon »), mesurés dans les
conditions mobiles de Lighthouse :
- CPU ralenti 4× ;
- 150 ms d'aller-retour réseau, 1,6 Mb/s ;
- cache vide, 360 px.

| Mesure | Budget | Accueil | Comptes | Historique | Analyse | Profil |
|---|---|---|---|---|---|---|
| LCP | ≤ 2,5 s | **3,9 s** | **3,8 s** | 1,3 s | **3,9 s** | 1,4 s |
| CLS | ≤ 0,1 | 0,030 | 0 | 0 | 0 | 0,031 |
| JS transféré (compressé) | ≤ 200 Ko | 191 Ko | 186 Ko | 187 Ko | 195 Ko | 197 Ko |
| Polices | ≤ 50 Ko | **327 Ko** | **327 Ko** | **327 Ko** | **327 Ko** | **327 Ko** |

**Réactivité (INP).** Mesurée avec l'API Event Timing, CPU 4× :
- ouverture de la feuille de saisie : 160 à 208 ms la première fois (un essai sur deux au-dessus de 200 ms), puis 40 à
  72 ms ;
- clavier numérique : 24 à 32 ms ;
- changement de sens : 40 à 64 ms ;
- onglet « Jours » : 72 à 96 ms ;
- choix d'un jour : 32 à 40 ms.

**Ce qui dépasse le budget : le LCP et les polices, avec une même cause principale.** Le layout racine, commun aux deux
espaces, précharge quatre familles sur chaque page :
- Newsreader droit (129 Ko) et italique (144 Ko) ;
- Archivo (34 Ko) ;
- IBM Plex Mono (2 × 10 Ko).

Le Personnel n'utilise qu'Archivo, plus Newsreader italique sur un seul style. Sur un réseau lent, les 273 Ko de
Newsreader occupent la bande passante jusqu'à environ 3,3 s, alors que le LCP attend une réponse du backend.

**Expérience faite** (puis annulée, `layout.tsx` restauré à l'identique) : `preload: false` sur Newsreader et Plex Mono
seulement.

| Après l'expérience | Accueil | Comptes | Analyse |
|---|---|---|---|
| LCP | 2,7 s | 2,6 s | 2,6 s |
| Polices | 35 Ko | 35 Ko | 35 Ko |

**Ce n'est pas appliqué**, car cela modifie un fichier commun à l'Entreprise (son chargement de polices). C'est à
décider par le porteur du projet. Deux options :
- **(a)** `preload: false` sur ces deux familles dans le layout racine. L'Entreprise les charge alors à la première
  utilisation plutôt qu'en avance.
- **(b)** Déclarer Newsreader et Plex Mono dans les layouts Entreprise seulement. Le Personnel ne les reçoit plus du
  tout, et l'Entreprise garde son préchargement.

Même avec (a), le LCP resterait autour de 2,6–2,7 s, un peu au-dessus de 2,5 s. Le reste vient de la chaîne
HTML → JS → appel au backend. Le réduire demanderait de charger les données côté serveur : un choix d'architecture,
hors de ce lot.

## Vérifié, sans correction nécessaire

- **Mouvement réduit** (`prefers-reduced-motion: reduce`). Aucune transition et aucune animation de plus de 120 ms sur
  l'accueil. Les règles existantes (P3.0) s'appliquent, et le compteur animé affiche sa valeur finale.
- **Mode sombre.** axe passe en sombre sur tous les écrans couverts par les e2e (P3.2 à P3.7). Les couleurs des
  graphiques ont été validées en P3.5.
- **Revue aux trois tailles** (360, 393 et 412 px, clair et sombre) : les e2e de chaque lot vérifient l'absence de
  débordement. Captures de P3.5 et P3.6 dans les dossiers de revue.

## Tests

- **Nouveau test e2e permanent** « Finition (P3.7) », sur les 5 écrans :
  - texte à 200 % : le titre double, et aucun défilement horizontal à 360 px ;
  - aucun défilement horizontal à 180 px ;
  - au clavier (40 tabulations par écran) : chaque élément ciblé a un anneau de focus, et aucun n'est entièrement
    sous la barre d'onglets.
- **Suite complète** (15 décembre 2026) :
  - `npm run check` : 0 erreur (2 avertissements préexistants), Vitest 196/196 ;
  - `npm run build` : OK ;
  - `npx playwright test` : 40/40 en 4,8 min (39 avant le lot), Entreprise comprise.
- **Tests backend** : non relancés, aucun fichier du backend n'est modifié.

## Limites connues (non traitées dans ce lot)

- **Non vérifiés.**
  - Un vrai lecteur d'écran (VoiceOver, TalkBack, NVDA) et un vrai téléphone : aucun n'est disponible dans cet
    environnement. Les noms accessibles sont vérifiés par axe et par les tests, ce qui ne remplace pas un essai réel.
  - iOS Safari : la taille de texte du système (Dynamic Type) n'agit pas sur les pages web ; seul le zoom de page
    (vérifié à 180 px) s'applique.
- **Polices et LCP** : en attente de ta décision, (a) ou (b) ci-dessus.
- **Ouverture de la feuille de saisie** à la limite de 200 ms la première fois, sur CPU ralenti 4×.
- **UX-1, partiellement réglé.** À 360 px, un montant de 26 caractères tient maintenant sur sa propre ligne sans
  coupure. Un montant plus large que la colonne (à 180 px, ou au-delà d'environ 10²⁰) se coupe encore n'importe où.
  Couper seulement entre les groupes demanderait de changer le format des montants (`money.ts`), testé de près : non
  fait ici.
- **Archivo** est servie sans son axe de largeur : `font-stretch` (108 et 112 %) n'a pas d'effet. C'est un réglage
  du layout racine commun, non modifié.
- **Reports des lots précédents.**
  - Pagination par décalage de l'historique : un curseur demanderait un changement du backend.
  - Pas d'infobulle sur les barres des six mois.
  - Pas de message dédié sur `/?account=closed`.
  - Bouton de fermeture du compte peu contrasté quand il est désactivé, en mode sombre.
