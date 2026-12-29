# KORAYA Personnel — backend de P3

Branche `feature/personal-web`. Ce document décrit le travail réalisé localement, sans push, fusion ni déploiement. Les
décisions mises en œuvre sont D1, D2 et D3 de [`p3-decisions.md`](p3-decisions.md), ainsi que les constats R1 à R6 de
[`p1-review.md`](p1-review.md).

## Contrat d'API ajouté

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/v1/me` | Nouveau champ `features.personalSpace` (D3) |
| POST | `/organizations/{id}/transactions/{tx}/cancellation` | Annule une opération déclarée (`If-Match`, `{reason}` de 3 à 500 caractères) (D1) |
| GET | `/organizations/{id}/transactions?cancelled=true\|false` | Filtre sur les opérations annulées ; `TransactionView` gagne `cancelledAt` et `cancellationReason` |
| GET | `/organizations/{id}/transfers/{tr}` | Détail d'un virement, y compris annulé |
| POST | `/organizations/{id}/transfers/{tr}/cancellation` | Annule le virement et ses deux jambes déclarées, de façon atomique (D1) |
| POST | `/organizations/{id}/transfers/{tr}/replacement` | Corrige un virement : l'ancien est annulé (« Corrigé ») et le nouveau est créé dans la même transaction. Accepte `Idempotency-Key` (D1) |
| POST | `/organizations/{id}/accounts/{acc}/balance-declarations` | Accepte désormais `Idempotency-Key` (R2) |
| GET | `/organizations/{id}/balances` | Nouveau champ `archivedAccountsLeftOut` (R5) |
| GET | `/organizations/{id}/personal-analytics?from&to` | Ventilations par devise : catégorie et sens, compte, compte × catégorie (frais inclus), jour et mois (D2) |

`TransferView` gagne `cancelledAt`, `cancellationReason`, `replacesTransferId` et `replacedByTransferId`. Le contrat
complet est dans [`docs/api/openapi.yaml`](../api/openapi.yaml), régénéré à partir de l'application testée, et les
types web dans `frontend/src/lib/api/schema.d.ts`.

## Garanties tenues en base de données (migration V21)

- **Opération annulée.** Elle porte ensemble l'auteur, la date et le motif de l'annulation, et elle est exclue. Seule
  une opération déclarée peut être annulée. Une fois annulée, elle ne change plus jamais : pas de réintégration, pas
  de modification ni de changement de catégorie, pas de seconde annulation, pas de suppression.
- **Virement.** Il ne peut plus être réécrit (R1) : seule son annulation est possible, une seule fois, et seulement
  s'il ne contient pas de jambe importée. Un virement annulé est conservé : il ne peut pas être délié. Ses jambes ne
  peuvent être exclues qu'une fois le virement annulé.
- **Remplacement.** Un virement est remplacé au plus une fois, par un virement du même espace, et le virement remplacé
  est forcément annulé.
- **Retour arrière.** Le script `deploy/rollback/R21__personal_cancellation.sql` est refusé tant qu'une annulation
  existe ; testé.

## Règles appliquées par le serveur

- **Interrupteur `fincore.personal.enabled`** (D3). Désactivé par défaut et en production ; activé dans les tests et
  dans la pile locale `docker-compose.yml`. Désactivé, tout espace personnel répond 404, propriétaire compris, avec la
  même réponse que pour un inconnu. L'interrupteur ne fait que fermer l'accès : il ne remplace aucune vérification
  d'autorisation. L'export des données et la fermeture du compte fonctionnent dans les deux cas.
- **Type de catégorie** (R3, espaces personnels uniquement). Une catégorie INCOME ne reçoit que des entrées et une
  catégorie EXPENSE que des sorties ; ANY reçoit les deux. La règle est vérifiée à la saisie, au changement de
  catégorie, lors d'une modification qui inverse le sens, à la correction, au changement de type de la catégorie et à
  l'archivage avec réaffectation. L'Entreprise n'est pas concernée.
- **Totaux et analyse.** Ils suivent les mêmes règles que la vue d'ensemble :
  - les opérations exclues ou annulées et les deux jambes des virements ne comptent pas ;
  - les frais d'un virement de même devise sont rattachés à la période et au compte de la jambe sortante ;
  - un virement annulé ne compte plus aucun frais ;
  - les devises ne sont jamais additionnées entre elles.

## Écarts par rapport aux décisions, à valider

- **Version périmée : 409 au lieu de 412.** Une version périmée renvoie `409 CONCURRENT_MODIFICATION`, comme partout
  ailleurs dans l'API (aucun endpoint ne renvoie 412). D1 mentionnait 412 ; j'ai gardé la convention existante pour
  que le client n'ait qu'un seul cas à gérer.
- **Annulation d'un virement sans `If-Match`.** Un virement n'a pas de numéro de version. La concurrence est gérée par
  un verrou sur la ligne : deux annulations simultanées donnent une réussite et un `ALREADY_CANCELLED`.

## Tests

`./gradlew test --rerun` (JDK 21, PostgreSQL via Testcontainers), exécuté le 14 décembre 2026 : **264 tests, 0 échec,
0 erreur, 0 ignoré** (251 avant P3). `AuditCoverageIT` appelle chaque nouvel endpoint et vérifie son événement d'audit.
Le contrat `openapi.yaml` exporté par cette exécution est identique, octet pour octet, au fichier enregistré dans le
dépôt. Les types web ont été régénérés et `tsc --noEmit` ne signale aucune erreur.

Non vérifié à ce stade :
- la pile locale `fintech-core-*` n'a pas été redémarrée sur cette branche ;
- aucun écran web n'utilise encore ces endpoints (lots P3.0 et suivants).

Nouveaux tests d'intégration :
- `PersonalFeatureOffIT` (2) : le serveur lancé avec l'interrupteur désactivé ;
- `PersonalCancellationIT` (8) : annulation, remplacement, R1, R2, R3, profil ;
- `PersonalAnalyticsIT` (2) : chaque ventilation retombe sur la vue d'ensemble, avec des lignes exclues, annulées,
  des frais, un virement annulé et un virement entre devises ; confidentialité ; R5 ;
- `PersonalRollbackIT` (3) : chaîne 21 → 20 → 18 → 21, et refus du retour arrière quand une annulation existe.
