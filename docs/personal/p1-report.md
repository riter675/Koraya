# KORAYA Personnel — rapport du lot P1 (architecture et fondations backend)

Branche `feature/personal-foundations`, partie de `main` 600e4d6. Rien n'est fusionné ni déployé.

Légende :
- **conçu** : décrit et décidé ;
- **développé** : code écrit ;
- **testé** : couvert par un test automatisé exécuté, avec son résultat ;
- **validé** : accepté par toi. Rien ne l'est encore.

## 1. Décisions

| Décision | Document | État |
|---|---|---|
| L'espace personnel est une organisation `PERSONAL` à membre unique ; isolation par le garde d'accès et la RLS existants | ADR-0024 | conçu, développé, testé |
| Faits déclarés à côté des faits importés : origine, exclusion réversible, correction sans toucher la source, virements, soldes déclarés et estimés | ADR-0025 | conçu, développé, testé |
| Permissions rattachées à un type d'espace : une fonction métier n'existe pas dans un espace personnel, une fonction personnelle n'existe pas dans une entreprise | ADR-0024, `Permissions.kt` | conçu, développé, testé |
| Fermeture du compte = effacement de l'espace personnel, par une fonction de purge unique | ADR-0024, V19 | conçu, développé, testé |

Modèle de données et règles détaillées : [p1-data-model.md](p1-data-model.md).
Questions juridiques ouvertes : [compliance-questions.md](compliance-questions.md).

## 2. Migration V19 (additive)

- **Colonnes ajoutées** : `organization.kind` ; `financial_transaction.origin`, `recorded_by`, `excluded_at`, `exclusion_reason`, `corrects_transaction_id`. `import_job_id` et `source_row_number` deviennent nullables, mais seulement pour les opérations déclarées (CHECK).
- **Tables ajoutées** : `transfer` et `balance_declaration`, avec RLS et des politiques tenant et système.
- **Garde-fous en base** (triggers) :
  - kind immuable ;
  - membre unique ;
  - fonctions métier refusées dans un espace personnel ;
  - immuabilité selon l'origine ;
  - forme des virements ;
  - déclarations de solde en ajout seul.
- **Purge** : `purge_personal_space`, exécutable par le rôle système uniquement.
- **Élargissement** : `transaction_change.old_value` et `new_value` passent à 500 caractères, pour un historique complet des libellés.
- **Impact sur l'existant** : aucune ligne existante ne change de sens (kind `BUSINESS`, origine `IMPORT`). Les messages d'erreur des lignes importées sont identiques à V4.

## 3. Impacts sur KORAYA Entreprise

- `GET /organizations` ne liste plus que les entreprises (aucun espace personnel n'existait avant).
- `TransactionView` : `importJobId` et `sourceRowNumber` deviennent optionnels dans le contrat (toujours présents pour les imports), plus six champs nouveaux.
- Export CSV : deux colonnes ajoutées en fin de ligne (`origin`, `excluded`).
- `OrganizationView.kind` ajouté ; `myPermissions` ne contient plus les permissions personnelles.
- Types OpenAPI régénérés pour le web et le mobile ; `tsc` passe sur les deux.
- Web : libellés ajoutés (codes d'erreur, actions et objets d'audit, 3 permissions). Le test miroir des permissions lit désormais les noms d'entrée seulement. Aucun écran modifié.

## 4. Tests

Exécutés le 2026-12-13 sur cette branche :

| Commande | Résultat |
|---|---|
| `./gradlew test --tests 'com.fincore.personal.*'` | 13 tests, 0 échec |
| `./gradlew test` (suite complète, migration V19 finale) | 249 tests, 0 échec, 0 erreur |
| `npx playwright test` (web, pile locale reconstruite avec V19) | 20/20 |
| `npx vitest run` (web) | 57/57, après ajout des libellés français des nouveaux codes d'erreur, actions d'audit et permissions (tests qui imposent ce miroir) |
| `npx eslint` (web) | 0 avertissement |
| `npx jest` (mobile) | 26/26 |
| `tsc --noEmit` web et mobile après régénération des types | 0 erreur |

Couverture :
- **`PersonalSpaceIT` (6 tests)** :
  - ouverture idempotente et concurrente ;
  - masquage dans la liste des organisations ;
  - permissions par type d'espace ;
  - fonctions métier refusées par l'API et par la base ;
  - le propriétaire d'une entreprise dont la titulaire est administratrice tente tous les endpoints personnels (par chemin, par identifiant depuis son propre espace, avec une clé API) : 404 partout, rien n'est modifié ;
  - RLS brute ;
  - purge seule voie de suppression ;
  - export ;
  - fermeture du compte ;
  - règle « dernier propriétaire » inchangée pour les entreprises.
- **`PersonalFinanceIT` (7 tests)** :
  - idempotence ;
  - historique des modifications ;
  - conflit de version ;
  - validations ;
  - immuabilité des imports ;
  - correction sans altération de la source ;
  - anti double comptage ;
  - règles inchangées pour les entreprises ;
  - virements (frais, multi-devise, liaison concurrente, protection des jambes, dé-liaison) ;
  - soldes en ajout seul avec repli ;
  - éditions concurrentes.

## 4 bis. Revue ciblée avant clôture (V20)

| Point revu | Constat | Traitement |
|---|---|---|
| Migration V19 : retour arrière | Flyway (édition libre) n'a pas d'annulation. | Script `deploy/rollback/R20-R19__personal_space.sql` : refuse tant qu'il existe une donnée personnelle, sinon revient exactement en version 18. `PersonalRollbackIT` : migrer → annuler → migrer de nouveau sur une base neuve ; refus sans aucun changement si un espace personnel existe. |
| Suppression définitive | La purge était appelable par le rôle système pour n'importe quel espace personnel, même d'une personne active. | **Corrigé (V20)** : la purge exige que le compte du titulaire soit déjà `CLOSED`. La fermeture marque le compte fermé puis purge, dans la même transaction. Testé. |
| Membre unique | La base acceptait de passer l'adhésion du titulaire en `REVOKED` : l'espace serait devenu inaccessible (erreur 500 à la réouverture). | **Corrigé (V20)** : l'adhésion reste `ACTIVE`. La fermeture ne révoque plus que les adhésions d'entreprise. Testé. |
| Virements et frais | Modifier une jambe déclarée pouvait faire recevoir plus qu'envoyé dans une même devise : des frais négatifs, donc un gain fictif. | **Corrigé** : refus par le service (`TRANSFER_AMOUNT_MISMATCH`) et par la base, à la liaison comme à la modification. Testé. |
| Corrections et double comptage | Les règles (une ligne et sa correction ne comptent jamais ensemble ; une correction remplace une ligne importée exclue du même compte) n'étaient tenues que par le service. | **Renforcé (V20)** : tenues aussi par la base. Testé par SQL direct. |
| Contrôles d'accès | Garde, permissions par type d'espace, RLS, clés API, identifiants d'autres espaces (IDOR) : aucun défaut trouvé. Le titulaire ne peut pas quitter son espace (règle du dernier propriétaire). | Test ajouté. |

Limite non bloquante relevée : une opération déclarée puis retrouvée dans un relevé importé compte deux fois tant que la personne n'a pas exclu l'une ou l'autre. Le backend fournit l'exclusion ; la détection et la suggestion de doublon relèvent de l'UX (P2) puis d'un lot ultérieur.

## 5. Risques et limites

- **Purge** : réservée au rôle système et refusée tant que le compte du titulaire n'est pas fermé (V20).
- **Pas de solde importé** : les imports ne lisent pas encore le solde des relevés.
- **Pas de budgets personnels** pour l'instant.
- **Pas de conversion de devises** : les totaux restent par devise.
- **Interface** : rien n'est fait (P2/P3). Un espace personnel ouvert dans l'interface Entreprise actuelle afficherait des écrans refusés (403).
- **Hébergement et cadre juridique** : non validés. Tests limités aux données fictives ou consenties.

## 6. Critères pour passer en P2

1. Ta relecture des ADR-0024 et 0025 et du modèle.
2. Ta décision sur la fusion dans `main`. Pas de déploiement nécessaire pour P2 : les maquettes ne dépendent pas de la production.
