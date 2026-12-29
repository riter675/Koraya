# KORAYA Personnel — P3, cadrage du développement de l'interface

Statut : **approuvé avec amendements** le 13 décembre 2026 (section 0, qui prévaut sur la suite). Rien n'est encore
développé ; les décisions techniques bloquantes sont dans `p3-decisions.md`. Ce document découle de la direction P2 « Récit modulaire »
validée le 13 décembre 2026 (`p2-design-direction.md`, skill `koraya-design-system`) et du backend P1
(`p1-data-model.md`).

## 0. Amendements approuvés (13 décembre 2026)

1. **Annulation** : traçable, gérée explicitement par le backend. L'opération d'origine est conservée, avec le motif, la
   date et l'historique de l'annulation. Elle est exclue de tous les calculs, une double annulation est refusée, et
   l'historique l'affiche clairement. Le récapitulatif avant confirmation est conservé pour les virements. Les
   corrections après validation sont prévues. Cela remplace la décision 2 ci-dessous.
2. **P1 n'est pas disponible en production.** P3 avance sur les contrats API et des données fictives. Avant
   l'intégration complète : revue de V19/V20, des permissions, de l'isolation des espaces et des endpoints.
3. **Le backend est l'unique source de vérité financière.** Pas de second moteur de calcul côté frontend. Les aperçus et
   animations peuvent être optimistes, mais les valeurs finales sont confirmées par le backend.
4. **Images** : variantes WebP/AVIF 480/800/1200 commitées. Les PNG originaux sont rangés dans
   `design-sources/photos/personnel/` (non suivi par git) et régénérables par `frontend/scripts/optimize_photos.py`.
5. **Activation** : le drapeau est contrôlé côté serveur et ne remplace jamais les vérifications d'autorisation.
   L'espace Personnel reste inaccessible tant que les validations ne sont pas obtenues.
6. **Organisation** : branche `feature/personal-web`, commits locaux, lots P3.0 à P3.7. Aucun push, aucune fusion et
   aucun déploiement sans accord explicite. Les décisions techniques bloquantes sont présentées avant d'être implémentées.

Priorités : intégrité financière, sécurité, qualité fonctionnelle et cohérence UX, avant la ressemblance aux maquettes.

## 1. Point de départ (vérifié dans le dépôt le 13 décembre 2026)

| Élément | État |
|---|---|
| Backend P1 | commits `689c8c9` + `64d5f7c` sur `feature/personal-foundations`, contenus dans `design/personal-experience`. Ni poussés, ni fusionnés, ni déployés (`main` s'arrête à V18 ; P1 ajoute V19 et V20, rollback prêt). |
| Web (Next.js 16.5.1) | espace Entreprise sous `/app/[orgId]`, proxy générique `bff/api/[...path]`, types OpenAPI déjà régénérés avec les endpoints personnels (`/me/personal-space`, `/balances`, `/personal-overview`…). Composants réutilisables : Toast, Skeleton, Dialog, Tabs, Field, Button. Tests : Vitest + Testing Library, Playwright + axe. |
| Mobile (Expo 58, RN 0.88.2) | application Entreprise (dépenses, transactions, organisations). Ni Reanimated ni expo-haptics. Jamais vue sur un vrai téléphone. |
| Photos | 7 PNG fournis dans `frontend/public/photos/` (environ 2 Mo chacun, non commités). |

## 2. Décisions à prendre (avec ma recommandation)

1. **Plateforme d'abord : le web mobile-first** (Next.js), l'app Expo ensuite (P4).
   Pourquoi : le web est servi tout de suite par la production existante, sur n'importe quel téléphone et sans frais.
   Publier sur les stores demande un compte Apple (99 $/an) et un compte Google (25 $), plus des builds EAS.
   Le web a aussi déjà la chaîne de tests (Playwright, axe) et les types de l'API.
   L'app Expo reprendra les jetons, la logique de calcul et les textes en P4.
2. **« Annuler » après une saisie.** Le backend P1 ne permet pas de supprimer une opération déclarée.
   - Recommandation pour P3 : Annuler = exclure l'opération avec le motif automatique « Annulée juste après la saisie ».
     Elle ne compte plus nulle part, reste visible (barrée) dans l'historique, et l'action est auditée.
     C'est honnête et ne demande aucun changement de backend.
   - Les virements ne peuvent pas être annulés en un geste : délier puis exclure les deux jambes n'est pas atomique.
     La feuille de virement affiche donc un récapitulatif (envoyé, reçu, frais) avant de valider, et pas de toast « Annuler ».
   - Alternative : un endpoint de suppression d'une saisie récente (quelques minutes). C'est un changement de backend, à
     décider à part.
3. **Aucune nouvelle dépendance web.** CSS, Web Animations, View Transitions avec repli, `scroll-snap`,
   `navigator.vibrate` quand il existe (pas sur iOS Safari : sans vibration là-bas, c'est voulu).
   Reanimated et expo-haptics sont reportés à P4.
4. **Masqué derrière un drapeau tant que rien n'est validé.** Un drapeau côté serveur (`PERSONAL_SPACE_ENABLED`,
   désactivé par défaut) cache l'entrée de l'espace personnel. Aucune ouverture à de vrais utilisateurs et aucune
   donnée réelle avant les validations juridique, sécurité et infrastructure.
5. **Branche et livraison.**
   - Travail sur `feature/personal-web`, créée depuis `design/personal-experience` (qui contient P1).
   - Commits locaux au fil des lots, identité riter675, sans trailer.
   - Pousser, fusionner dans `main` et déployer (migrations V19 et V20 comprises) : trois accords séparés, demandés à la fin
     d'un lot testé.
6. **Photos.**
   - Générer des variantes WebP et AVIF en 480, 800 et 1200 px (comme pour `commercante-*`) et ne commiter que celles-ci.
   - Déplacer les PNG originaux dans `design-sources/`, ignoré par git, si vous êtes d'accord.

## 3. Lots

Chaque lot se termine testé, avec un commit local, et peut être montré seul. L'ordre suit le parcours d'un nouvel
utilisateur.

| Lot | Contenu | Endpoints | Taille |
|---|---|---|---|
| **P3.0 Fondations** | Thème Personnel `[data-space="personal"]` clair/sombre/auto (jetons de `tokens.md`) ; coque mobile : barre d'onglets en bas + bouton central, zones sûres ; sur ordinateur : colonne centrale de 480 px avec rail latéral ; formatage fr-FR (espace fine insécable, « FCFA ») ; primitives : feuille (crans, glisser pour fermer), clavier numérique, carrousel (snap, points, souris), nombre animé, toast ; couche de données (requêtes, aperçu optimiste puis confirmation par le backend, **aucun calcul financier**) ; drapeau ; variantes photo | `GET /me/personal-space` | L |
| **P3.1 Arrivée** | Bienvenue en 4 étapes, création de l'espace, choix des comptes (crée sources et comptes, dont CASH), assemblage du cube, première déclaration de solde | `POST /me/personal-space`, `POST /sources`, `POST …/balance-declarations` | M |
| **P3.2 Accueil et comptes** | Accueil (phrase du mois, carrousel des poches, « À la une », récents) ; Comptes (portefeuille empilé, EUR à part, sources) ; Compte (en-tête par compte, carte de calcul, opérations et déclarations, déclarer, retirer une déclaration) | `/balances`, `/personal-overview`, `/transactions`, `/balance-declarations` | L |
| **P3.3 Saisir** | Feuille Dépense / Entrée / Virement, clé d'idempotence, validation, frais affichés avant d'enregistrer, « Annuler » (décision 2) | `POST /transactions/declared`, `POST /transfers` | M |
| **P3.4 Historique et opération** | Recherche, filtres par compte et par type, détail d'une opération : importée (corriger, exclure avec motif), déclarée (modifier avec historique, `If-Match`), jambe de virement (délier) ; réintégrer | `GET /transactions` (+ `excluded`), `PATCH …/declared`, `PUT/DELETE …/exclusion`, `POST …/corrections`, `DELETE /transfers/{id}` | M |
| **P3.5 Analyse** | 6 mois (un appel par mois), Catégories (totaux fournis par le backend, voir D2, jusqu'aux opérations), Flux compte → catégorie, Jours (calendrier) ; plusieurs devises affichées séparément | `/personal-overview?from&to`, `/transactions` | M |
| **P3.6 Profil et états** | Profil (sécurité, thème, export, fermeture du compte — endpoints existants), carte KORAYA Entreprise, états : premier jour, chargement, hors ligne, conflit `If-Match`, erreurs | existants `/auth/*`, `/me/*` | S |
| **P3.7 Finition** | Audit d'accessibilité (axe + manuel : lecteur d'écran, clavier, 200 % de texte), budget de performance, revue visuelle aux 3 tailles, mouvement réduit, mode sombre | — | S |

## 4. Définition de « terminé » (pour chaque lot)

- `npm run check` (lint, typecheck, Vitest) au vert, et les tests backend toujours au vert s'ils sont touchés (ils ne
  devraient pas l'être).
- Tests Playwright sur des **données fictives** créées par un script de seed dédié (le registre P2 : 248 350 FCFA
  estimés, net + 188 850). Les montants affichés sont vérifiés contre ce registre.
- axe sans violation sérieuse ou critique ; cibles tactiles de 44 px au minimum ; contraste mesuré.
- Rendus contrôlés à 360 × 780, 393 × 852 et 412 × 915, en clair et en sombre.
- Chaque animation a sa version réduite ; aucune action financière n'attend la fin d'une animation.
- Compte rendu honnête : ce qui est **développé**, **testé** (avec la commande et son résultat) et ce qui reste à
  **valider** par vous.
- Essai sur votre téléphone : seulement sur l'environnement de développement, avec un compte fictif, si vous le souhaitez.

## 5. Hors périmètre de P3

- L'app Expo et les stores (P4).
- Tout changement de backend (sauf décision séparée sur l'annulation).
- Budgets personnels, objectifs, conversion de devises, synchronisation bancaire ou mobile money, file d'attente hors
  ligne : capacités absentes de P1, non simulées.
- KORAYA Entreprise : aucune modification de ses écrans ni de son comportement.

## 6. Risques

| Risque | Parade |
|---|---|
| Écart entre un aperçu optimiste et la valeur du backend | l'aperçu est marqué « en cours », remplacé par la réponse du backend ; en cas d'échec, il est retiré et un message l'explique |
| P1 jamais déployé alors que P3 en dépend | déploiement de P1 proposé séparément, avec le rollback R20-R19 déjà testé |
| Glissement vers l'Entreprise (styles partagés) | thème cloisonné sous `[data-space="personal"]` ; les tests E2E Entreprise existants doivent rester au vert |
