# KORAYA Personnel — P2, direction UX/UI

Statut : **conçu et validé** par le porteur du projet le 13 décembre 2026 (direction « Récit modulaire », Latérite
comprise). Rien n'est **développé** : aucune interface implémentée, backend et Entreprise inchangés. La P3 (développement)
attend son propre cadrage.
Maquettes : canevas « KORAYA Personnel — direction UX/UI (P2) » (https://claude.ai/artifact/6Ahp1H3VkHMa86DKzwYdQB) :
page 1 direction, page 2 prototypes jouables, page 3 explorations ; les pistes précédentes sont archivées.
Standards réutilisables : skill projet `.claude/skills/koraya-design-system/`.

## 1. Recherche

- **Marque** : cube modulaire unique (`frontend/src/components/brand/cube-geometry.ts`), palette officielle navy, deep,
  forest, champagne, ivoire, sable ; Archivo (interface) et Newsreader (titres Entreprise). Les deux ont été repris sans
  modification ; le cube n'est jamais redessiné à la main.
- **Entreprise** : direction « Registre » (ivoire, filets, serif, bureau d'abord). Le Personnel s'en distingue par la
  composition et le geste, pas par une autre marque.
- **Backend** : endpoints vérifiés dans le code (espace, opérations déclarées, corrections, exclusions, virements,
  déclarations de solde, soldes estimés, vue d'ensemble par période, profil : sessions, double authentification, mot de
  passe, export, fermeture, appareils). Résumé dans `references/backend-truth.md` du skill.
- **Clients** : web Next.js 16 (Tailwind v4, jetons dans `globals.css`), mobile Expo 58 (`mobile/src`). Les jetons de la
  proposition sont pensés pour les deux (tableau unique → CSS et `tokens.ts`).
- **Références visuelles** : les deux images annoncées n'étaient pas jointes au message. J'ai travaillé à partir de leur
  description écrite (A : couleur, illustration, récit ; B : sombre premium, cartes, carrousels, graphiques soignés).
- **Skills** :
  - utilisés : `ux-product-design` (méthode, vérification des contrastes), `dataviz` (règles de graphiques), le type
    Design des artifacts (canevas) ;
  - disponibles dans le répertoire officiel, non installés : plugin Anthropic **Design** (critique, revue
    d'accessibilité, design system, rédaction UX), maintenu par Anthropic et pertinent pour les revues de P3. Son
    installation se fait par l'utilisateur depuis la carte proposée ;
  - écartés : skills communautaires de design system (périmètre « nouveau projet », Tailwind générique ou
    néo-brutaliste), sans rapport avec une marque déjà établie.

## 2. Trois explorations

| | A · Modules | B · Récit | C · Pouls |
|---|---|---|---|
| Thème | sombre | clair | clair (adaptatif) |
| Accueil | chiffre héros + carrousel de modules | une phrase sur le mois + illustration de données | un seul écran filtré par compte, barres par jour |
| Compte | carte qui montre le calcul du solde | frise déclaration → opérations | même écran, puce de compte active |
| Analyse | 6 mois entrées/sorties + catégories | diagramme de flux comptes → catégories | calendrier des dépenses + catégories |
| Onboarding | le cube s'assemble | photo + personnages | cocher ses comptes, le cube prend forme |

Évaluation et notes : page 1 du canevas. Totaux sur 35 : A 31, B 24, C 27.

## 3. Direction consolidée : « Récit modulaire » (remplace « Modules vivants »)

Retour de validation du 13 décembre 2026 : l'identité éditoriale de B devient la base, la structure de C et les pièces
premium de A s'y ajoutent. « Modules vivants » (base A) est archivé dans le canevas pour comparaison.

- **De B, l'identité** : une phrase humaine en tête d'écran (Newsreader italique), photographie éditoriale et personnages
  modulaires, ivoire, vert profond et tons naturels, Latérite pour les récits.
- **De C, la structure** : recherche et filtres par compte dans l'historique, calendrier des dépenses, onboarding où l'on
  coche ses comptes.
- **De A, le premium** : poches en cartes dans un carrousel tactile, portefeuille empilé qui s'ouvre sur son calcul,
  carte « comment ce solde est calculé ».
- **Pas tout beige** : un bloc dominant par écran. Les poches portent leur couleur (mobile money champagne, banque forêt,
  espèces sable, EUR nuit), l'analyse a un bandeau forêt, les récits une carte Latérite profonde (#9A4A2E, texte ivoire 5,5:1).
- **Carrousels** : poches (accueil), « À la une » (accueil), sources d'opérations (comptes), en-tête du compte (une page par
  compte). Défilement natif avec arrêt sur carte, la voisine visible, points cliquables, glissement à la souris sur ordinateur.
- **Analyse interactive** : 6 mois touchables (décembre partiel marqué *), vues Catégories (dépliable jusqu'aux opérations),
  Flux (compte → catégorie, filtrable par compte) et Jours (calendrier, un jour → ses opérations). Flux et Jours sont
  agrégés côté client sur le mois chargé : aucun nouvel endpoint n'est supposé.
- **Mouvement** : spécification complète et démos jouables (page 1 du canevas, « Mouvement »), avec haptique iOS / Android et
  version réduite de chaque animation. Reanimated et expo-haptics ne sont pas installés dans l'app Expo : à justifier en P3.
- **Images** : neuf photos du dépôt (`frontend/public/photos/`). Commerçante (bienvenue), « À vous seul » (étape 2),
  famille, recompter, relevé T-Money et trajets (carrousel « À la une »), relevé bancaire (sources), premier jour (état
  vide), équipe (carte KORAYA Entreprise). Jamais de photo dans les écrans de chiffres (analyse, détail d'un compte).
  Les sept nouvelles sont des PNG d'environ 2 Mo : en P3, produire des variantes WebP/AVIF 480/800/1200 comme pour la commerçante.

## 4. Un seul registre fictif

Tous les montants des maquettes viennent de `p2-mockups/ledger.py` (1–13 décembre 2026, contrôlé par assertions) :
59 500 déclarés + 285 000 entrés − 95 650 dépensés − 500 de frais de virement = **248 350** estimés
(mobile money 64 850, banque 165 000, espèces 18 500). Net du mois + 188 850. Catégories 95 650, jours et flux 96 150
(frais compris) : les trois vues se recoupent. Mois précédents dérivés du même fichier.

Incohérences corrigées dans les explorations : Analyse C affichait « Sorties − 95 650 » à côté d'un net de + 188 850
(→ « Sorties et frais − 96 150 ») ; le calendrier C totalisait 47 650 avec un faux « jour le plus dépensé » (→ valeurs du
registre, le loyer du 2 décembre est le plus gros jour) ; le diagramme de flux B avait des volumes inventés (→ flux réels).

## 4 bis. Canevas

Page 1 « Direction consolidée » : direction, mouvement (démos), tailles réelles et plateformes. Page 2 « Prototypes
jouables » : bienvenue, accueil (avec saisie, annulation, virement et frais), comptes, compte (déclarer, exclure,
réintégrer), historique, analyse, profil, états. Page 3 : les explorations A, B, C avec chiffres corrigés. Archives : v1,
« Modules vivants », recommandation v2.

Vérification (rendu local Chromium des mêmes fichiers, pas le moteur du canevas, pas un appareil physique) : 7 écrans à
360 × 780, 393 × 852 et 412 × 915 sans erreur ni débordement ; 31 contrôles d'interaction réussis (montants après saisie,
annulation, virement avec frais, déclaration, exclusion, filtres, recherche, mois, catégories, flux, jours, onboarding).

## 5. Revue critique

J'ai fait des rendus réels des écrans (Playwright, 390 × 844) pour les relire. Corrigé avant présentation :

1. **Analyse** : décembre (13 jours) était comparé tel quel à des mois complets, et une phrase annonçait « vos meilleurs
   13 premiers jours ». Décembre est maintenant marqué « en cours » (barres atténuées, astérisque) et la phrase est
   neutre. La rangée de mois en puces doublait le graphique : supprimée.
2. **Historique** : la confirmation d'enregistrement était en haut de la liste, contrairement à la règle du skill.
   C'est maintenant un toast en bas, avec « Annuler ».
3. **Accueil** : la ligne qui explique le solde se coupait mal. Raccourcie.
4. **États** : le squelette de chargement était presque invisible en thème clair. Contraste renforcé.
5. **Exploration B** : une catégorie du diagramme de flux sortait du cadre. Corrigé.
6. **Dates** : des jours de la semaine étaient faux pour décembre 2026. Corrigés.
7. **Données** : les montants se recoupent d'un écran à l'autre (soldes, flux du mois, catégories, virement et frais).

Limites restantes :
- Les illustrations sont dessinées en SVG pour la maquette. Une version finale demanderait un travail d'illustrateur
  dans le même style.
- La variante sombre ne couvre que les 4 écrans qui portent le plus de chiffres.
- L'écran d'import CSV n'est pas redessiné : il existe déjà côté Entreprise et sera adapté en P3.

## 6. Capacités absentes (documentées, non promises)

Totaux par catégorie (endpoint), historique du solde, budgets et objectifs, conversion de devises (refusée par
principe), synchronisation bancaire, solde lu dans un relevé, détection de doublon déclaré/importé, file hors ligne,
photo de profil, préférences de notification par type. Détail : `references/backend-truth.md`.
