# KORAYA Personnel — P2, direction UX/UI

Statut : **conçu**, à valider. Aucune interface implémentée, backend et Entreprise inchangés.
Maquettes : canevas « KORAYA Personnel — direction UX/UI (P2) » (https://claude.ai/artifact/6Ahp1H3VkHMa86DKzwYdQB),
pages 1 à 4 ; la page « v1 » garde la première piste, archivée.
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

## 3. Direction retenue : « Modules vivants »

- Ossature de A : modules de compte en carrousel (le seul carrousel de l'application), carte « calcul du solde ».
- Voix de B : une phrase humaine par écran (Newsreader italique), photo et personnages pour l'arrivée et les états vides,
  une couleur expressive ajoutée, la **Latérite** (#C2683F, texte #9A4A2E), réservée aux illustrations et aux moments
  de récit. C'est la seule couleur ajoutée à la palette officielle : **à valider**.
- Geste de C : filtres par compte dans l'historique, onboarding où l'on coche ses comptes.
- Thèmes : clair par défaut, sombre complet, automatique selon l'appareil. Contrastes mesurés (`references/tokens.md`).
- Écartés pour l'instant : le diagramme de flux et le calendrier. Ils demandent un total par catégorie que le backend
  ne fournit pas encore ; on peut l'agréger côté client sur un mois, pas sur une analyse longue.

## 4. Proposition complète (page 3 du canevas)

20 écrans mobiles reliés (Play) : bienvenue, à vous seul, vos comptes, espace prêt, accueil, comptes, compte,
historique, opération importée, exclure (feuille), opération déclarée et historique, ajouter (feuille), virement,
déclarer un solde, analyse, profil et réglages. Variantes sombres : accueil, compte, ajouter, analyse.
Page 4 : états (chargement, premier jour, hors ligne et conflit, succès) et mouvement (courbe, durées, gestes, iOS et
Android, tablette et ordinateur).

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
