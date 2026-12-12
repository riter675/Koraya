# KORAYA Personnel — Phase 0 : diagnostic et cadrage

Audit du dépôt `riter675/Koraya` au 13 décembre 2026 (branche `main` = `600e4d6`, en production).
Aucun code n'a été modifié pour ce diagnostic.

Légende : **[Existe]** déjà en place · **[Partiel]** existe mais ne couvre pas le besoin · **[À faire]** absent · **[Reco]** recommandation.

---

## 1. État actuel du projet

- **[Existe]** KORAYA Entreprise est en production (single-host, Tailscale Funnel), CI GitHub Actions au vert.
  - Inscription avec vérification d'e-mail, double authentification.
  - Organisations multi-membres, sept rôles.
  - Import CSV/XLSX, rapprochement à quatre yeux, dépenses avec approbation, budgets, rapports.
  - Journal d'audit, clés d'API, webhooks, centre d'aide, export RGPD et fermeture de compte.
- **Tests :** 236 tests backend, 20 E2E Playwright (dont axe), 57 tests unitaires web, 26 tests mobile.
- **[Existe]** Une application mobile Expo 58 / React Native 0.88 : connexion, déverrouillage biométrique, vue d'ensemble, transactions, dépenses, profil. Orientée entreprise.
- **Branches :**
  - `main` est la production ;
  - `feature/koraya-visual` porte le travail visuel, identique à `main` ;
  - `feature/koraya-v3` et `feature/koraya-v4` sont des branches historiques, fusionnées ou annulées.
- **Rien n'existe aujourd'hui pour les particuliers :** ni espace personnel, ni choix Personnel / Entreprise à l'inscription.

## 2. Architecture réellement présente

| Couche | Technologie | Remarque |
|---|---|---|
| Backend | Kotlin, Spring Boot 4.1, JDBC (pas JPA) | Monolithe modulaire (ADR-0001), 16 modules |
| Base | PostgreSQL 17, Flyway V1→V18 | RLS par organisation (ADR-0014), rôle runtime sans privilèges (ADR-0020), chiffrement par enveloppe (ADR-0021) |
| Auth | Sessions opaques côté serveur, cookies HttpOnly via BFF, CSRF, TOTP | ADR-0003 |
| Web | Next.js 16 App Router, React Query, Tailwind v4 | 6 thèmes dont clair, sombre et contraste élevé |
| Mobile | Expo Router, SecureStore, LocalAuthentication | ADR-0023 |
| Déploiement | Docker Compose, Caddy, ClamAV, Mailpit/Gmail | Sur le PC de l'utilisateur |

**Trois règles structurantes**, toutes à respecter pour le Personnel :

1. **Le locataire est dans le chemin.** `/api/v1/organizations/{orgId}/…` (ADR-0008). `AccessGuard` vérifie l'appartenance, puis la base filtre chaque ligne par `organization_id` (RLS, fermeture par défaut).
2. **Registre, pas grand livre** (ADR-0002). Les transactions sont des faits *importés*, immuables (trigger SQL). Seules les annotations changent, chacune tracée dans `transaction_change`. Aucun solde n'est présenté comme vérifié.
3. **Montants en entiers.** `amount_minor BIGINT` et devise explicite par ligne : aucun flottant. Les rapports ne mélangent jamais deux devises.

## 3. Fonctionnalités réutilisables

| Besoin Personnel | Ce qui existe | Statut |
|---|---|---|
| Comptes, inscription, e-mail, 2FA, sessions | `identity` complet | **[Existe]** réutilisable tel quel |
| Isolation des données | RLS + AccessGuard par organisation | **[Existe]** si l'espace personnel est un locataire |
| Sources et comptes | `financial_source` (BANK, MOBILE_MONEY, OTHER…), `financial_account` avec devise, archivage sans perte | **[Partiel]** pas de type Espèces, pas de solde déclaré |
| Import de relevés | Pipeline CSV/XLSX : association des colonnes, empreinte anti-doublon, erreurs ligne par ligne, antivirus, fichiers chiffrés | **[Partiel]** pas d'aperçu avant validation, pas de PDF |
| Transactions | Recherche plein texte, filtres, catégories, historique des annotations | **[Partiel]** pas de saisie manuelle (`import_job_id` obligatoire), suppression interdite |
| Catégories | `transaction_category` (revenu / dépense) | **[Existe]** à pré-remplir pour un particulier |
| Budgets | Table `budget` par catégorie et période, seuil d'alerte | **[Partiel]** consommé par les *dépenses approuvées* (logique entreprise), pas par les transactions |
| Rapports | Flux par catégorie, par devise, par mois | **[Partiel]** base solide pour les insights |
| Transferts internes | — | **[À faire]** |
| Masquage des montants, thème sombre | Thèmes clair et sombre côté web | **[Partiel]** pas de masquage |
| Mobile natif | Expo, biométrie, stockage sécurisé, notifications | **[Partiel]** écrans entreprise seulement |
| Confidentialité | Export des données, fermeture de compte | **[Existe]** à étendre à l'espace personnel |

## 4. À préserver pour KORAYA Entreprise

- **Données :** schéma et migrations V1–V18, aucune colonne retirée ni renommée. Toute évolution passe par des migrations additives.
- **Garanties de sécurité :**
  - le trigger d'immuabilité des transactions importées ;
  - les politiques RLS ;
  - la règle des quatre yeux ;
  - la couverture d'audit, imposée par un test.
- **Contrats :**
  - les URL `/api/v1/organizations/{orgId}/…` et le contrat OpenAPI (le mobile et les clés d'API en dépendent) ;
  - le parcours d'inscription actuel, qui doit continuer à mener à la création d'une organisation.
- **Interface :** l'identité Registre, le cube et la palette.

## 5. Ce qu'il faut construire pour KORAYA Personnel

**Données** (toutes **[À faire]**) :
1. **Type d'espace :** Personnel ou Entreprise.
2. **Type de source Espèces.**
3. **Transactions saisies à la main :** modifiables, avec historique de chaque changement.
4. **Annulation par marquage**, jamais par suppression.
5. **Soldes déclarés datés**, plus un solde *estimé* calculé et étiqueté comme tel.
6. **Transferts entre ses propres comptes**, exclus des revenus et dépenses.
7. **Budgets alimentés par les transactions** catégorisées.
8. **Catégories par défaut** adaptées aux particuliers : alimentation, transport, logement, téléphone et data, famille et solidarité, tontine, santé, scolarité…

**Produit** (toutes **[À faire]**) :
- choix de l'espace à l'inscription et onboarding ;
- accueil personnel ;
- comptes ;
- ajout rapide d'opération ;
- activité ;
- import avec aperçu ;
- insights v1 ;
- masquage des montants ;
- version native mobile.

## 6. Risques

**Techniques et fonctionnels**

| Risque | Gravité | Réponse proposée |
|---|---|---|
| La saisie manuelle et les soldes déclarés s'écartent de l'ADR-0002 (« registre ») | Élevée | Un nouvel ADR : les faits importés restent immuables ; les faits *déclarés* sont modifiables avec historique ; tout chiffre porte son origine (importé / déclaré / estimé) |
| Toucher au trigger d'immuabilité casse une garantie Entreprise | Élevée | Trigger étendu, pas assoupli : l'immuabilité reste totale pour l'origine IMPORT, test dédié |
| Fuite entre espace personnel et organisation | Critique | L'espace personnel est un locataire RLS à part entière, accessible à son seul propriétaire ; tests d'isolation étendus |
| Double comptage des transferts | Élevée | Transfert = paire de lignes liées, exclue des agrégats ; tests de règles financières |
| Formats Mobile Money inconnus (Mixx by Yas, Flooz) | Élevée | Commencer par CSV/XLSX, collecter de vrais relevés anonymisés auprès des testeurs avant d'écrire des modèles d'import ; PDF plus tard |
| Lecture des SMS Mobile Money sur Android | Moyenne | Tentant mais très encadré par Google Play (permission SMS) ; à exclure du MVP |
| Je ne peux pas afficher l'app native sur cette machine | Moyenne | Construire d'abord la version web mobile-first, testable automatiquement à 375 px ; le natif ensuite, vérifié sur votre téléphone |
| Dérive de périmètre | Moyenne | Lots fermés, un MVP en 7 points, objectifs et insights avancés après |

**Exploitation et conformité**

| Risque | Gravité | Réponse proposée |
|---|---|---|
| Hébergement sur un PC personnel pour un produit grand public | Élevée | Suffit pour des testeurs ; pas pour une ouverture publique (disponibilité, sauvegardes hors site) |
| Cadre légal togolais (protection des données, loi n° 2019-014 et autorité de contrôle) | Élevée | Avis juridique avant toute ouverture publique ; point déjà ouvert sur l'hébergement. Je ne tranche pas cette question |
| Volume d'e-mails (Gmail, environ 500 par jour) | Faible au début | Passer à un service transactionnel une fois un domaine acquis |

## 7. Architecture recommandée [Reco]

**L'espace personnel est une organisation de type `PERSONAL`.** C'est le choix central.
- **Isolation, droits et audit :** il hérite sans réécriture de la RLS, d'AccessGuard, des imports, des catégories, de l'historique des modifications, de l'audit, de l'export RGPD et du chiffrement.
- **Contraintes côté serveur :**
  - un seul espace personnel par personne ;
  - un seul membre, son propriétaire ;
  - invitations, clés d'API, webhooks, dépenses à approuver et rapprochement refusés ;
  - aucun administrateur d'organisation ne peut le voir.
- **Pas de second backend :** les routes restent celles du locataire, plus un raccourci `/api/v1/me/personal-space`.

**Pourquoi pas des tables personnelles séparées** (filtrées par `user_id`) : cela dupliquerait l'import, les catégories, l'audit et la RLS, soit deux fois plus de code et de surface d'attaque, pour la même isolation.

**Migration V19, uniquement additive :**
- `organization.kind` (BUSINESS par défaut, donc rien ne change pour l'existant) ;
- type de source `CASH` ;
- `financial_transaction` :
  - `origin` IMPORT ou MANUAL ;
  - `import_job_id` facultatif pour MANUAL ;
  - `voided_at` ;
  - `transfer_id` ;
- table `balance_declaration` (compte, montant en unités mineures, date de valeur, auteur) ;
- table `transfer`, qui relie un débit et un crédit du même espace.

**Règles financières :**
- **Solde estimé :** dernière déclaration + flux postérieurs, toujours affiché « estimé au … ».
- **Patrimoine :** total par devise, jamais additionné entre devises. La conversion viendra plus tard, avec une source de taux documentée.
- **Transfert entre deux devises :** chaque jambe garde sa devise.

**Côté produit :**
- **Web :** une route `/personal` séparée de `/app/[orgId]`, avec sa propre navigation inférieure. Elle partage le design system et le client API.
- **Mobile :** dans la même app Expo, un sélecteur d'espace au démarrage, puis l'interface personnelle native (phase 5).

## 8. Parcours utilisateur proposé [Reco]

1. **Bienvenue** : le cube s'assemble (animation existante du chargeur), une phrase de valeur.
2. **Choix** : deux grandes cartes, « Personnel » (mes comptes, mon Mobile Money, mes espèces) et « Entreprise » (ma PME).
3. **Compte** : prénom, nom, e-mail, mot de passe, avec la même politique de mot de passe qu'aujourd'hui.
4. **Vérification de l'e-mail** : écran d'attente avec renvoi du lien.
5. **Profil** (facultatif) : comment vous appeler.
6. **Devise** : XOF présélectionnée.
7. **Trois façons d'ajouter des données** : saisir à la main, importer un relevé, plus tard. Aucune n'est imposée.
8. **Premier compte** (facultatif) : choisir parmi Mobile Money, Banque, Espèces ; nom (« Flooz perso ») ; solde actuel déclaré.
9. **Arrivée sur l'accueil** : si rien n'est saisi, état vide guidé avec un seul bouton « Ajouter un compte ».

Un utilisateur Entreprise existant pourra ouvrir son espace personnel depuis le sélecteur d'espace, sans nouvelle inscription.

## 9. Direction UX/UI proposée [Reco]

- **Même marque, ton plus chaleureux :**
  - le cube intact, la même palette (navy, ivoire, or, forêt) et les mêmes polices (Newsreader pour les chiffres, Archivo pour le texte) ;
  - des cartes arrondies, des couleurs de catégories et des micro-interactions plus présentes que dans l'espace Entreprise.
- **Retenu de Revolut (ergonomie seulement) :**
  - le chiffre principal en tête ;
  - des cartes de comptes défilant horizontalement ;
  - l'historique groupé par jour ;
  - une feuille d'ajout rapide accessible partout ;
  - des graphiques lisibles d'un coup d'œil ;
  - des états vides qui proposent une action.
  - Aucun élément visuel de Revolut n'est repris.
- **Navigation inférieure :** Accueil, Activité, un bouton central « + » (ajouter une opération, un transfert, importer), Comptes, Insights. Le profil passe par l'avatar en haut de l'accueil : cela garde l'action la plus fréquente à portée de pouce. Écart assumé avec les cinq onglets du brief.
- **Confiance visible :**
  - chaque montant porte son origine (importé, déclaré, estimé) ;
  - la date de mise à jour figure sous chaque compte ;
  - un œil masque les montants, mémorisé sur l'appareil.
- **Mouvement :** transitions d'écran courtes, chiffres qui se posent à l'arrivée des données, progression des budgets animée une fois. Mouvement réduit respecté, pas de flou sur téléphone modeste.
- **Thèmes :** clair et sombre dès le départ, en réutilisant le mécanisme de thèmes existant.

## 10. Plan d'exécution priorisé

| Lot | Contenu | Livrable vérifiable |
|---|---|---|
| **P1 — Cadrage visuel** | ADR-0024 (espace personnel, faits déclarés) ; maquettes mobiles de l'onboarding, de l'accueil, de l'activité, des comptes et de la feuille d'ajout ; tokens du design system | Maquettes à valider avant d'écrire le moindre écran |
| **P2 — Fondations** | Migration V19, services Espace / Comptes / Soldes déclarés / Saisie manuelle / Transferts, gardes serveur, API | Tests d'intégration : isolation personnel ↔ organisation, transferts non comptés, immuabilité des imports intacte, montants exacts |
| **P3 — MVP web mobile-first** | Choix à l'inscription, onboarding, accueil, comptes, ajout d'opération et de transfert, activité avec recherche et filtres, masquage | E2E des parcours critiques à 375 px et sur ordinateur, axe |
| **P4 — Import et insights v1** | Import avec aperçu, modèles CSV/XLSX à partir de vrais relevés anonymisés, principales catégories, comparaison de périodes, dépenses récurrentes | Tests d'import et de calcul, aucune conclusion sans données suffisantes |
| **P5 — Budgets personnels** | Budgets mensuels par catégorie alimentés par les transactions, alertes | Tests de règles |
| **P6 — Application native** | Espace personnel dans l'app Expo, biométrie, ajout rapide | Vérifié sur votre téléphone (Expo Go), tests jest |
| **Plus tard** | Objectifs d'épargne, conversion de devises documentée, connecteurs officiels quand ils existent et sont autorisés | — |

Chaque lot se termine par les tests réellement exécutés et un déploiement seulement sur votre accord. KORAYA Entreprise reste couvert par sa suite de tests existante à chaque lot.

## Décisions à valider avant de commencer

1. **Architecture :** espace personnel = organisation de type PERSONAL (section 7).
2. **Écart à l'ADR-0002 :** les opérations saisies à la main et les soldes déclarés sont modifiables avec historique ; les opérations importées restent immuables.
3. **Ordre :** le web mobile-first d'abord, l'app native ensuite (P6).
4. **Ouverture au public :** testeurs uniquement, avec données fictives ou consenties, tant que l'avis juridique et l'hébergement ne sont pas réglés.
