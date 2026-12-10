# KORAYA V2 — État des lieux (phase 0)

Établi sur le code au commit `7c515d4` (main), le 10 décembre 2026. Chaque constat ci-dessous a été vérifié dans le code,
pas dans la documentation. Les constats sont classés selon la grille du cahier V2.

## 1. Inventaire

| Zone | Contenu mesuré |
|---|---|
| Backend | Kotlin / Spring Boot, ~9 800 lignes, 17 modules (identity, organizations, authorization, financialdata, imports, transactions, reconciliation, expenses, reports, audit, developer, notifications, privacy, keymanagement, retention, shared) |
| API | 105 opérations REST (43 GET, 45 POST, 6 PATCH, 3 PUT, 8 DELETE), erreurs RFC 9457, OpenAPI généré pour web et mobile |
| Base | PostgreSQL, 15 migrations Flyway, RLS par organisation (V8), colonnes `version` (verrou optimiste) sur la plupart des agrégats |
| Tests backend | ~5 700 lignes, 216 tests verts (unitaires + intégration Testcontainers) |
| Web | Next.js, ~12 300 lignes, 13 modules fonctionnels, BFF avec cookies HttpOnly, CSRF, CSP |
| Mobile | Expo SDK 58, ~7 800 lignes, 12 écrans, 26 tests |
| Exploitation | Compose mono-hôte (Caddy, Postgres + pgBackRest, ClamAV, Mailpit), CI GitHub Actions, déploiement à porte CI |

## 2. Ce qui fonctionne et ne doit pas être réécrit

- **Import** : type de fichier détecté par contenu (jamais par l'extension seule), anti zip-bomb, montants en `BigDecimal` puis
  unités mineures (aucun flottant), séparateurs et signes comptables (`(1 500)`, `1500-`), doublons par empreinte SHA-256
  et index unique, traitement idempotent via outbox, rapport d'erreurs par ligne.
- **Rapprochement** : moteur à trois niveaux (exact, fort, approximatif < 80 %), détection des candidats multiples en
  exception, confirmation à quatre yeux dès qu'il y a un écart, annulation (reverse) tracée.
- **Sécurité** : RLS, rôles avec garde-fous (dernier propriétaire, escalade de rôle), MFA TOTP + codes de secours,
  sessions révocables, rotation des jetons, chiffrement des champs, audit, clés d'API et webhooks signés.
- **Budgets** : consommé (APPROVED + PAID) et engagé (SUBMITTED) calculés en SQL, chevauchements interdits par contrainte.
- **Mobile** : rafraîchissement de jeton à vol unique, verrou biométrique au retour d'arrière-plan, pushs génériques.
- **Rapports** : agrégés par devise (jamais de somme multi-devises), fragments SQL interpolés limités à des valeurs d'enum.

Réécrire ces parties ferait perdre des garanties testées sans bénéfice mesurable.

## 3. Constats

| # | Zone | Constat | Classe | Preuve |
|---|---|---|---|---|
| 1 | Web / compte | L'API de modification du profil existe (`PUT /api/v1/me`) mais la page Compte n'affiche que le nom, sans formulaire | Fonctionnalité manquante | `AccountPage.tsx:44`, `MeController` |
| 2 | Web / compte | Phrase de confirmation de fermeture en anglais : `CLOSE MY ACCOUNT` | Défaut confirmé (UX) | `AccountPage.tsx:231` |
| 3 | Web / MFA | Enrôlement TOTP sans QR code : secret et lien `otpauth` en texte seulement | Limitation confirmée | `AccountPage.tsx:198` |
| 4 | Web / imports | Le motif de rejet est traduit, mais le message détaillé affiché dessous vient du backend en anglais | Défaut confirmé (UX) | `ImportDetail.tsx:86`, `RecordNormalizer.kt` |
| 5 | API / catégories | Schéma prêt pour l'archivage (`archived_at`) mais ni renommage ni archivage exposés | Fonctionnalité manquante | migration V4, liste des routes |
| 6 | API / sources et comptes | Même situation : `archived_at` en base, aucune route de modification ou d'archivage | Fonctionnalité manquante | migration V4 |
| 7 | API / budgets | Pas de modification (montant, période, seuil) ; pas de colonne `version` sur `budget` ; seul l'archivage existe | Fonctionnalité manquante | V6, `BudgetService` |
| 8 | Budgets | « Engagé » = soumis, « consommé » = approuvé ou payé. Le cahier V2 distingue prévu / engagé / consommé : faut-il que consommé = payé seulement ? | Décision produit | `BudgetService.kt:154-156` |
| 9 | Imports | Encodage (UTF-8 / Windows-1252) et format de date à choisir à la main ; seul le délimiteur est détecté | Limitation confirmée | `FileReaders.kt:73,105` |
| 10 | Imports | Pas d'aperçu côté serveur avant import ; pas de durée de traitement ni de rapport téléchargeable | Fonctionnalité manquante | `ImportController` |
| 11 | Rapprochement | L'interface montre niveau, confiance, écart de montant et de date, mais pas le détail des critères (similarité du libellé, référence) | Amélioration UX | `MatchingEngine.kt:150`, `MatchView` |
| 12 | Notifications | Aucun centre de notifications in-app (ni table, ni API, ni écran) ; seuls e-mails et pushs existent | Fonctionnalité manquante | aucune route |
| 13 | Identité | Pas de changement d'adresse e-mail vérifié | Fonctionnalité manquante | `AuthController` (e-mail non modifiable) |
| 14 | Organisations | Transfert de propriété possible indirectement (promouvoir un autre propriétaire puis se rétrograder), sans parcours dédié | Amélioration UX | `MembershipService.kt:161-203` |
| 15 | Rapports | Pas d'utilisation des budgets, pas de dépenses par fournisseur, pas de comparaison de périodes | Fonctionnalité manquante | liste des routes `reports` |
| 16 | Mobile | Pas de brouillon persistant ni de cache hors ligne en lecture | Limitation confirmée | aucun stockage persistant hors session |
| 17 | Exploitation | Hébergement sur un PC personnel ; Docker Desktop ne redémarre pas seul ; sauvegardes non configurées | Limitation confirmée | constaté le 10/12 |
| 18 | Conformité | Hébergement de données réelles non validé (IPDCP Togo) : données synthétiques uniquement | Validation juridique requise | REMEDIATION_PLAN, point 1 |

Aucun défaut de sécurité exploitable n'a été trouvé lors de cette passe. Cette passe ne remplace pas un test d'intrusion
indépendant, que le cahier V2 exige aussi.

## 4. Proposition de lots

Chaque lot est livrable seul, testé, et met à jour l'OpenAPI ainsi que les deux clients générés.

| Lot | Contenu | Constats |
|---|---|---|
| **A. Finitions compte et sécurité** | Édition du profil, phrase de fermeture en français, QR code TOTP (bibliothèque maintenue, rendu local, jamais de service tiers), messages d'import en français | 1, 2, 3, 4 |
| **B. Référentiels complets** | Renommer et archiver catégories, sources et comptes, avec refus si des données en dépendent ou réaffectation ; budgets modifiables avec `version` et historique | 5, 6, 7 (+ 8 une fois tranché) |
| **C. Import V2** | Détection d'encodage et de format de date, aperçu serveur sans double traitement, durée et rapport d'erreurs CSV téléchargeable | 9, 10 |
| **D. Rapprochement explicable** | Critères détaillés par proposition (montant, date, référence, libellé), comparaison côte à côte, revue par lot respectant les quatre yeux | 11 |
| **E. Centre de notifications** | Table, API paginée, lu/non lu, préférences, liens profonds web et mobile, alimenté par l'outbox existante | 12 |
| **F. Rapports et tableau de bord** | Utilisation des budgets, dépenses par fournisseur, comparaison de périodes, tableau de bord orienté actions | 15 |
| **G. Identité avancée** | Changement d'e-mail vérifié, parcours de transfert de propriété | 13, 14 |
| **H. Mobile V2** | Brouillons persistants, cache en lecture, préférences de notification | 16 |

Ordre recommandé : A (rapide, visible), puis B (fondation des autres lots), puis C, D, E.

## 5. Avancement

- **Lot A livré** : constats 1 à 4 traités (profil modifiable, phrase `FERMER MON COMPTE`, QR code TOTP avec clé masquée,
  diagnostics d'import en français). En plus : 4 codes d'erreur sans message français ajoutés (web et mobile), le détail
  anglais de l'API n'est plus jamais affiché, et un test vérifie que chaque code d'erreur du backend a un message français.
- **Lot B livré** : constats 5 à 7 traités (migration V16).
  - Sources, comptes et catégories : renommage sous `If-Match`, archivage, restauration, liste avec `includeArchived`.
    Le type d'une source et la devise d'un compte restent non modifiables.
  - Archiver un compte conserve ses transactions et refuse les nouveaux imports. Une source ne s'archive qu'une fois ses
    comptes archivés. Une catégorie ne s'archive pas tant que des dépenses en cours ou des budgets actifs l'utilisent ;
    la réaffectation de ses transactions est optionnelle et tracée transaction par transaction.
  - Budgets : modification (nom, plafond, période, seuil) sous `If-Match`, motif obligatoire pour le plafond ou la période,
    plafond inférieur à l'utilisation refusé sans confirmation explicite, table `budget_revision` et `GET …/history`.
  - Écrans web de gestion correspondants. Les verrous `FOR SHARE` empêchent un import ou une dépense de démarrer sur un
    compte ou une catégorie archivés au même instant.
  - Le constat 8 (sémantique consommé / engagé) attend toujours une décision : la sémantique actuelle est conservée.

