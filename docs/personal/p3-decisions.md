# KORAYA Personnel — P3, décisions techniques bloquantes

Statut : **approuvé** par le porteur du projet le 13 décembre 2026 (D1 à D6 telles que recommandées). Chaque décision donne une recommandation, l'alternative
écartée et la raison. Les faits viennent du dépôt (V19/V20, `p1-data-model.md`, OpenAPI) au 13 décembre 2026.

## D1. Annulation et correction, gérées par le backend

**Constat.** Une opération déclarée ne peut pas être supprimée : le trigger `financial_transaction_guard` refuse tout
DELETE, hors purge à la fermeture du compte. L'exclusion existe (`excluded_at`, `exclusion_reason`) mais elle est
réversible (`DELETE …/exclusion`). Un virement ne se délie que par `DELETE /transfers/{id}`, qui laisse ses deux jambes
comme des opérations ordinaires.

**Recommandation : l'annulation est une exclusion définitive et marquée.**
- Nouvelle migration : trois colonnes sur `financial_transaction`, `cancelled_at`, `cancelled_by` et
  `cancellation_reason` (3 à 500 caractères).
- Contraintes en base :
  - une opération annulée est aussi exclue (même horodatage) ;
  - l'annulation est irréversible : le trigger refuse de remettre `cancelled_at` ou `excluded_at` à NULL, et refuse
    toute modification d'une ligne annulée ;
  - seules les opérations déclarées (`MANUAL`) s'annulent ; une ligne importée reste exclue ou corrigée.
- Pourquoi réutiliser l'exclusion : chaque calcul existant (`/balances`, `/personal-overview`, `/transactions/summary`,
  l'index des lignes actives) filtre déjà `excluded_at IS NULL`. Une annulation est donc exclue de tous les calculs sans
  toucher un seul agrégat, et sans risque d'en oublier un.
- Endpoint : `POST /organizations/{id}/transactions/{tx}/cancellation` avec `{ reason }` et `If-Match`.
  - Une seconde annulation répond 409 `ALREADY_CANCELLED`.
  - Une version périmée répond 412, comme les autres `If-Match`.
  - La ligne est auditée. Sa modification est consignée dans `transaction_change`.
  - `TransactionView` gagne `cancelledAt` et `cancellationReason` ; `GET /transactions` accepte `cancelled`.
- Le bouton « Annuler » du toast appelle le même endpoint avec le motif « Annulée juste après la saisie ». Il n'y a pas
  de délai : l'opération est enregistrée tout de suite, puis annulée si vous le demandez.
- Historique : « Annulée le 13 déc. à 18:52 — motif », ligne barrée, montant sans effet.

**Virements.**
- Le récapitulatif avant confirmation est conservé (envoyé, reçu, frais).
- `transfer` gagne `cancelled_at`, `cancelled_by` et `cancellation_reason`.
- Endpoint `POST /transfers/{id}/cancellation` : il annule, en une seule transaction SQL, le virement et ses deux jambes
  déclarées. Le trigger accepte alors l'exclusion d'une jambe dont le virement est annulé. Les frais disparaissent avec
  le virement.
- Un virement qui relie des lignes importées ne s'annule pas : il se délie (endpoint existant).

**Corrections après validation.**
- Opération déclarée : la modification avec historique et `If-Match` existe déjà (`PATCH …/declared`). Une ligne
  annulée n'est plus modifiable.
- Opération importée : la correction et l'exclusion avec motif existent déjà.
- Virement déclaré : `POST /transfers/{id}/replacement` annule l'ancien virement (motif « Corrigé ») et crée le nouveau
  dans la même transaction, avec `replaces_transfer_id` vers l'ancien. Rien n'est jamais à moitié corrigé.
- Déclaration de solde : le retrait existe déjà et constitue l'annulation traçable.

*Écarté :* une suppression dans un délai de quelques minutes, qui perd la trace. Une exclusion avec un motif
automatique, qui reste réversible et ne répond donc pas à votre amendement 1.

## D2. Analyse : des totaux calculés par le backend

**Constat.** `/personal-overview` donne les entrées, les dépenses, les frais et le net par devise sur une période. Il ne
donne ni catégories, ni comptes, ni jours. Agréger `/transactions` côté client créerait le second moteur de calcul
écarté par l'amendement 3.

**Recommandation :** un endpoint de lecture `GET /organizations/{id}/personal-analytics?from&to`, par devise :
- `byCategory` : montant et nombre d'opérations, les dépenses et les entrées séparées ;
- `byAccount` : entrées, sorties et frais ;
- `byAccountCategory` : les flux du diagramme, frais compris ;
- `byDay` : sorties du jour, frais compris ;
- `byMonth` : entrées, dépenses, frais et net, pour la série de 6 mois en un seul appel.

Les règles sont exactement celles de l'aperçu : lignes exclues ou annulées et jambes de virement ignorées, frais à part,
calculs en NUMERIC et `AGGREGATE_OVERFLOW` en cas de dépassement. Des tests d'intégration vérifient que chaque section
retombe sur les totaux de `/personal-overview`. Les cartes « À la une » (part de la famille, nombre de trajets) en sont
tirées.

*Écarté :* l'agrégation côté client, à cause de l'amendement 3.

## D3. Drapeau d'activation côté serveur

**Recommandation :** une propriété `fincore.personal.enabled`, à `false` par défaut et en production, à `true` dans les
profils de développement et de test.
- Quand elle vaut `false` :
  - `POST/GET /me/personal-space` et toute requête vers une organisation de type `PERSONAL` répondent 404 ;
  - ce contrôle s'ajoute dans `AccessGuard` après l'authentification et **en plus** des permissions, jamais à leur
    place.
- Les droits sur les données restent actifs quel que soit le drapeau : l'export (`/me/data-export`) et la purge à la
  fermeture du compte fonctionnent toujours.
- `GET /me` gagne `features.personalSpace`. Le web n'affiche l'entrée que si elle vaut `true`, et la route serveur
  renvoie 404 sinon. Le web ne décide jamais seul.

## D4. Revue de P1 avant le backend de P3

**Recommandation : la revue d'abord.** Avant d'écrire la nouvelle migration, je fais la revue demandée de V19/V20, des
permissions par type d'espace, de l'isolation (RLS, `AccessGuard`, 404) et des endpoints, et je vous présente le
rapport.
- Corrections et ajouts passent par de **nouvelles migrations** (V21 et suivantes). V19 et V20 ne sont jamais modifiées,
  même non déployées : elles ont déjà été appliquées aux bases de test et de développement.

## D5. Emplacement dans le web

**Recommandation :** une route `/app/personnel` avec sa propre mise en page (barre d'onglets, thème
`[data-space="personal"]`).
- L'identifiant de l'espace est résolu côté serveur par `/me/personal-space` ; il n'apparaît pas dans l'URL.
- Les routes Entreprise `/app/[orgId]` ne sont pas touchées.

*Écarté :* réutiliser `/app/[orgId]` avec un test sur le type d'espace. Cela mélange les deux coques et risque de
laisser fuir des styles vers l'Entreprise.

## D6. Environnement et données

Développement et tests sur la pile locale `fintech-core-*`, construite depuis `feature/personal-web`, avec un script de
seed fictif (le registre P2). La production `koraya-*` n'est pas touchée.

## Ordre proposé après approbation

1. Revue de P1 (D4), rapport à vous.
2. Backend de P3 avec tests : drapeau (D3), annulation et correction (D1), analyse (D2), dans une ou deux migrations.
   Le contrat OpenAPI est mis à jour et les types web régénérés.
3. P3.0 à P3.7 côté web, lot par lot, sur ce contrat.
