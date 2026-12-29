# KORAYA Personnel — revue de P1 avant l'intégration de P3 (décision D4)

Revue du 13 décembre 2026, sur la branche `feature/personal-web` (P1 = commits `689c8c9` + `64d5f7c`). C'est une revue
de lecture : rien n'a été modifié. Les corrections proposées passeront par de nouvelles migrations (V21 et suivantes),
jamais en modifiant V19/V20.

## Périmètre lu

- **Base de données** : `V19__personal_space.sql` et `V20__personal_space_hardening.sql` (schéma, triggers, RLS, purge)
  et les droits accordés (V8, V13).
- **Autorisations** : `Permissions.kt` (permissions par type d'espace, rôles) et `AccessGuard.kt` (appartenance, MFA,
  type d'espace, contexte RLS).
- **Services** : `PersonalSpaceService`, `DeclaredTransactionService`, `TransferService`, `BalanceService`, et les points
  de contact partagés (`TransactionService.categorize`, liste des organisations, export et fermeture du compte).
- **Endpoints** : `PersonalController` (14 routes) et le proxy BFF du web.
- **Tests** : `PersonalSpaceIT`, `PersonalFinanceIT`, `PersonalRollbackIT`, `PrivacyIT`, `AuditCoverageIT`.

## Ce qui tient (vérifié dans le code)

- **Isolation à deux barrières.** Chaque service appelle `AccessGuard.require` dans sa transaction : appartenance
  ACTIVE, sinon 404 sans révéler l'existence. Le guard passe ensuite au rôle `fincore_app` avec `app.org_id`, donc la RLS
  s'applique même si une requête oublie son filtre. Les tables `transfer` et `balance_declaration` ont leur politique
  RLS.
- **Espace à un seul membre, garanti par la base.** Le créateur est le seul membre, OWNER et ACTIVE (trigger V20). Les
  invitations, clés d'API, webhooks, fournisseurs, dépenses, budgets et rapprochements sont refusés par trigger. Les
  permissions sont filtrées par type d'espace (`NOT_AVAILABLE_FOR_SPACE_KIND`).
- **Intégrité financière en base, pas seulement dans le code.**
  - Les lignes importées sont immuables et aucune ligne n'est supprimée, hors purge.
  - Une correction n'est jamais comptée en même temps que la ligne qu'elle remplace.
  - Dans un virement de même devise, ce qui arrive ne dépasse jamais ce qui est parti, y compris après une modification.
  - Les déclarations de solde ne font que s'ajouter, et un retrait n'est possible qu'une fois.
  - Les sommes sont calculées en NUMERIC et converties exactement, sinon `AGGREGATE_OVERFLOW`.
- **Purge.** Elle n'est possible que pour un espace personnel dont le compte propriétaire est déjà fermé, par le rôle
  système uniquement, avec un marqueur de purge que les rôles d'exécution ne peuvent pas activer eux-mêmes. Les fichiers
  importés (BYTEA) sont effacés avec l'espace.
- **Concurrence.** Les verrous sur les lignes, l'`If-Match` sur les modifications, les clés d'idempotence sur la saisie et
  le virement, et la création concurrente de l'espace (index unique et `ON CONFLICT`) sont couverts par les tests.

## Constats

| # | Gravité | Constat | Effet | Correction proposée |
|---|---|---|---|---|
| R1 | Moyenne | Le rôle applicatif peut modifier (UPDATE) une ligne `transfer` : droits par défaut de V8, et aucun trigger n'interdit la mise à jour. Le trigger revérifie la forme, mais `created_by`, `created_at` et les jambes peuvent être réécrits. Aucun code ne le fait aujourd'hui. | Un bogue futur pourrait réécrire un virement sans trace. | Nouvelle migration : `transfer` devient immuable, sauf les colonnes d'annulation de D1, renseignées une seule fois. |
| R2 | Moyenne | `POST …/balance-declarations` n'accepte pas d'`Idempotency-Key`. | Un double appui sur mobile crée deux déclarations identiques. L'estimation reste juste (la dernière l'emporte), mais l'historique est pollué. | Prendre en charge `Idempotency-Key`, comme pour la saisie et le virement. |
| R3 | Moyenne | Rien ne vérifie que le type de catégorie (INCOME ou EXPENSE) correspond au sens de l'opération : ni à la saisie, ni lors d'un changement de catégorie, ni quand une modification inverse le signe. | Une entrée peut être classée dans « Alimentation ». Les totaux par catégorie de D2 seraient trompeurs. | Dans un espace personnel, refuser une catégorie de type opposé à la saisie, au changement de catégorie et à la modification (`CATEGORY_KIND_MISMATCH`). Les catégories ANY restent libres. D2 sépare de toute façon les entrées et les sorties. L'Entreprise n'est pas touchée. |
| R4 | Basse | Délier un virement déclaré en une fois laisse ses deux jambes compter comme entrée et dépense (limite connue de P1). | Des chiffres faux si l'utilisateur délie au lieu d'annuler. | Résolu par D1 (annulation de virement). Dans l'interface, « Délier » n'est proposé que pour les virements entre lignes importées. |
| R5 | Basse | `/balances` ignore les comptes archivés sans le signaler. | Un compte archivé qui a encore un solde disparaît du total sans explication. | Ajouter `archivedAccountsWithEstimate` à la réponse, et une mention dans l'interface. |
| R6 | Info | Une ligne annulée (D1) devra aussi être refusée par la réintégration, la modification, la correction et la liaison en virement. La liaison est déjà couverte, puisqu'une ligne annulée est exclue. | — | À inclure dans les triggers et les tests de D1. |

Aucun constat ne touche l'isolation entre espaces ni les données de l'Entreprise.

## Tests

`./gradlew test --rerun` (JDK 21, Testcontainers PostgreSQL), lancé le 13 décembre 2026 vers 05 h, heure de Lomé :
**251 tests, 0 échec, 0 erreur, 0 ignoré**. Côté P1 : `PersonalSpaceIT` 6, `PersonalFinanceIT` 7, `PersonalRollbackIT` 2,
`PrivacyIT` 6, `AuditCoverageIT` 4.

Tests absents, à ajouter avec le backend de P3 :
- aperçu combinant correction et exclusion, virement entre devises, bornes de période (frais rattachés au mois de la
  jambe sortante) ;
- refus d'un UPDATE sur `transfer` (R1) ;
- idempotence d'une déclaration de solde (R2) ;
- refus d'une catégorie de type opposé (R3).

## Conclusion

**Aucun constat bloquant.** L'isolation des espaces, les permissions et les garanties financières de P1 tiennent, en base
comme dans le code. R1 à R3 (gravité moyenne) sont à corriger dans la même migration que D1/D2/D3, avant l'intégration
du web. R4 est résolu par D1 ; R5 est une amélioration de l'interface.

Ordre proposé pour le backend de P3, chaque étape avec ses tests d'intégration :
1. Drapeau `fincore.personal.enabled` (D3).
2. Annulation et correction (D1), avec R1 et R6.
3. Idempotence des déclarations (R2) et cohérence des catégories (R3).
4. Endpoint d'analyse (D2), avec R5.
5. Contrat OpenAPI mis à jour et types web régénérés.
