# KORAYA — Revue d'acceptation de la V2 (Phase 0 de la V3)

Date : 10 décembre 2026. Revue faite sans modification du code. Toutes les commandes citées ont été exécutées à cette
date ; leurs résultats sont reproduits tels quels.

## 1. État de départ

| Élément | Constat | Preuve |
|---|---|---|
| Dernier commit sur `main` | `8b58265` « Lot B: rename and archive reference data, revise budgets with history » | `git rev-parse HEAD origin/main` : identiques après `git fetch` |
| Arbre de travail | Propre, aucune modification non commitée | `git status -sb` |
| CI du dernier commit | 7 jobs verts : backend (tests unitaires et d'intégration, image), frontend (lint, types, tests, build), mobile (lint, types, tests), migrations (fichiers publiés immuables), end-to-end Playwright sur pile réelle, Gitleaks (historique complet), Trivy (dépendances et image) | https://github.com/riter675/Koraya/actions/runs/48639510411 |
| Historique CI | 6 dernières exécutions sur `main` toutes vertes (`43461bb` → `8b58265`) | API GitHub `actions/runs?branch=main` |
| Production | https://pc-nolido.tail997dbe.ts.net sert `8b58265`, migration V16 appliquée | journal Flyway du conteneur `koraya-app-1` : « now at version v16 » |

## 2. Base de l'évaluation : quels critères d'acceptation ?

Le cahier des charges V2 a été reçu **tronqué à la section 8** (« Unnecessary database round trip »). Les critères
d'acceptation éventuels des sections suivantes n'ont jamais été communiqués. Cette revue s'appuie donc sur :

1. les 18 constats de l'inventaire `docs/v2/BASELINE.md` (commit `4122042`), qui ont servi de périmètre à la V2 ;
2. les règles non négociables lisibles dans les sections 1 à 8 du cahier V2 (pas de banque, pas de réécriture de
   l'historique, un import n'est jamais un solde vérifié, contrat OpenAPI et clients générés synchronisés, aucune
   affaiblissement de la sécurité) ;
3. les dix vérifications demandées par la section 2 du cahier V3.

**Conséquence : la V2 ne peut pas être déclarée « acceptée » au sens du cahier, faute de critères complets.** Elle peut
seulement être évaluée sur ce qui est connu.

## 3. Résultats des vérifications

### 3.1 Tests (exécutés le 10/12/2026 sur `8b58265`)

| Suite | Commande | Résultat |
|---|---|---|
| Backend (unitaires + intégration, PostgreSQL Testcontainers) | `./gradlew --offline test --rerun` | **221 tests, 0 échec**, 39 classes |
| Web : types | `npx tsc --noEmit` | OK |
| Web : lint | `npm run lint` | 0 erreur, 2 avertissements antérieurs (fichiers de configuration) |
| Web : unitaires | `npx vitest run` | **49 / 49** |
| Mobile : types, lint, unitaires | `npx tsc --noEmit`, `npx expo lint`, `npx jest --ci` | OK, OK, **26 / 26** |
| End-to-end (Playwright) | job CI `end-to-end` | Vert sur `8b58265` (12 scénarios : accessibilité, responsive, session HttpOnly, rapprochement, dépense hors budget, rôles) |

**Réserve :** sur trois exécutions complètes du backend dans la journée, deux ont eu des échecs dans
`DeveloperPlatformIT` (limite de débit à fenêtre fixe d'une minute ; délai de nouvelle tentative d'un webhook). Les deux
tests passent isolément et ont passé sur la troisième exécution complète. Ce sont des tests **dépendants du temps**,
sans lien avec les lots V2, mais ils peuvent faire échouer la CI au hasard.

**Lacune de couverture :** les écrans ajoutés par le lot B (gestion des sources, catégories, révision de budget) sont
couverts par des tests d'intégration backend (`ReferenceDataLifecycleIT`, 4 tests) et ont été vérifiés manuellement
dans le navigateur, mais **aucun scénario Playwright** ne les couvre.

### 3.2 Migrations Flyway

- 16 migrations (V1 à V16), chacune créée en un seul commit et jamais modifiée ensuite (`git log` par fichier).
- Le job CI `migrations` refuse toute modification d'un fichier déjà publié.
- V16 appliquée sans erreur sur la base locale (données existantes en V15) et en production.

### 3.3 Isolation multi-tenant et privilèges

- Requête sur `pg_class` / `pg_policy` (base locale à jour) : **les 23 tables portant `organization_id` ont la RLS
  activée** et 2 politiques chacune (`tenant_isolation` pour `fincore_app`, `system_access` pour `fincore_system`) ;
  `audit_event` en a 4.
- Aucune table n'a `FORCE ROW LEVEL SECURITY`. C'est acceptable **uniquement** parce que l'application ne se connecte
  jamais en propriétaire des tables : `DatabasePrivilegeCheck` refuse de démarrer sinon, et le journal de production
  indique « Database runtime login … is least-privilege (no superuser, no BYPASSRLS, owns no table) ».
- `TenantIsolationIT` (9 tests) et les contrôles d'accès d'autres organisations dans les tests de chaque module : verts.

### 3.4 Sécurité observée sur le site déployé

| Contrôle | Résultat |
|---|---|
| TLS | Certificat Let's Encrypt valide jusqu'au 10/03/2027 |
| En-têtes | CSP stricte avec nonce et `strict-dynamic`, HSTS 1 an, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (dont `payment=()`) |
| Surfaces techniques | `/actuator/health`, `/v3/api-docs`, `/swagger-ui.html` : 404 ; API sans session : 401 |
| Journal d'audit | Test `AuditCoverageIT` : chaque route d'écriture a une politique d'audit déclarée et l'a produite pendant la suite |

Non vérifié : aucun test d'intrusion, aucun audit externe, aucune revue PCI (sans objet à ce stade : aucune donnée de
carte n'existe dans KORAYA).

### 3.5 Sauvegardes et restauration

| Point | Constat | Preuve |
|---|---|---|
| Outil | pgBackRest intégré à l'image PostgreSQL, script `deploy/single-host/backup.sh` | fichiers du dépôt |
| **Configuration en production** | **Aucune.** `backup.env` absent : le script s'arrête sans rien faire. Aucune tâche planifiée Windows ne l'appelle. | `ls deploy/single-host/backup.env` ; `schtasks /query` |
| Exercice de restauration | Réalisé le 09/12/2026 sur des conteneurs jetables : sauvegarde complète en 3 s, restauration à un instant donné en 4 s, 1000 lignes attendues retrouvées, dépôt chiffré illisible sans phrase secrète | `docs/operations/DISASTER_RECOVERY.md` §6.1 |
| Restauration de la production | **Jamais faite** (il n'existe aucune sauvegarde de production) | — |
| Données exposées au risque aujourd'hui | 3 comptes utilisateurs, 0 organisation, 0 transaction, 11 événements d'audit | requête de comptage sur la base de production |

### 3.6 Limites de production encore présentes

1. Hébergement sur un PC personnel exposé par Tailscale Funnel : un seul hôte, s'arrête avec le PC, Docker Desktop ne
   redémarre pas seul. Ce n'est **pas** une architecture à haute disponibilité.
2. Aucune sauvegarde de production (voir 3.5).
3. **Pas d'envoi d'e-mails réel** : `SMTP_HOST` n'est pas défini, les messages vont dans Mailpit sur le PC. Un vrai
   visiteur ne reçoit ni l'e-mail de vérification ni celui de réinitialisation : il **ne peut pas finir son inscription**.
4. Pas de supervision externe ni d'alerte qui préviendrait d'une coupure.
5. Hébergement de données réelles non validé juridiquement (IPDCP Togo) : données synthétiques uniquement.

## 4. Classement des constats V2

| # | Constat (BASELINE) | Classement | Preuve ou raison |
|---|---|---|---|
| 1 | Profil non modifiable sur le web | **Validé avec preuves** | commit `77c6535`, vérifié dans le navigateur (téléphone normalisé), CI verte |
| 2 | Phrase de fermeture en anglais | **Validé avec preuves** | `PrivacyIT` (phrase française + ancienne phrase acceptée), CI verte |
| 3 | TOTP sans QR code | **Validé avec preuves** | `77c6535`, activation vérifiée avec un code calculé |
| 4 | Messages d'import en anglais | **Validé avec preuves** | `77c6535` ; test `errors.test.ts` : chaque code d'erreur du backend a un message français |
| 5 | Catégories non renommables ni archivables | **Validé avec preuves** | `8b58265`, `ReferenceDataLifecycleIT`, vérification navigateur |
| 6 | Sources et comptes idem | **Validé avec preuves** | idem |
| 7 | Budgets non modifiables, sans version | **Validé avec preuves** | idem, historique `budget_revision` vérifié |
| 8 | Sémantique engagé / consommé | **Tranchée le 11/12/2026** : consommé = approuvé + payé (inchangé, seul bloquant à l'approbation) ; les dépenses soumises comptent pour l'alerte ; nouvel état « Dépassement en attente » (`OVERCOMMITTED`) quand consommé + engagé dépasse le plafond, et champ `availableMinor` = plafond − consommé − engagé | Question posée, non tranchée. Symptôme observé : un budget de 50 000 avec 60 000 de dépenses soumises s'affiche « Dans le budget » |
| 9 | Encodage et format de date manuels | **Non validé** | lot C non réalisé |
| 10 | Pas d'aperçu serveur ni de rapport d'import | **Non validé** | lot C non réalisé |
| 11 | Critères du rapprochement non détaillés | **Non validé** | lot D non réalisé |
| 12 | Pas de centre de notifications | **Non validé** | lot E non réalisé |
| 13 | Pas de changement d'e-mail | **Non validé** | lot G non réalisé |
| 14 | Pas de parcours de transfert de propriété | **Non validé** | lot G non réalisé |
| 15 | Rapports incomplets | **Non validé** | lot F non réalisé |
| 16 | Mobile sans brouillon ni cache | **Non validé** | lot H non réalisé |
| 17 | Exploitation sur PC personnel, sans sauvegarde | **Partiellement validé** | déploiement scripté et conditionné à la CI, TLS, exercice de restauration en laboratoire ; mais hôte unique, sauvegardes non configurées, pas d'e-mail sortant |
| 18 | Hébergement de données réelles non validé | **Bloqué par une dépendance externe** | avis juridique (IPDCP) requis |

**Bilan : 7 constats sur 18 validés avec preuves, 1 partiellement, 8 non traités, 1 en attente de décision, 1 bloqué
par une dépendance externe. La V2 est réalisée à 2 lots sur 8 (A et B).**

## 5. Problèmes critiques (règle bloquante de la section 2 du cahier V3)

| Problème | Critique ? | Raisonnement |
|---|---|---|
| Aucune vulnérabilité de sécurité connue dans le code | — | Rien trouvé par cette revue ni par Gitleaks/Trivy ; ce n'est pas une preuve d'absence (pas d'audit externe). |
| **Absence de sauvegarde de production** | **Oui, dès qu'une donnée réelle existe** | Aujourd'hui la base ne contient aucune donnée métier, donc aucune perte possible. Mais aucune donnée réelle (pilote, essai client) ne doit être acceptée tant que les sauvegardes externalisées et une restauration réussie de la production ne sont pas prouvées. |
| Hôte unique sur PC personnel | Oui pour toute exploitation réelle | Incompatible avec un service financier ouvert à des clients. |
| Pas d'e-mail sortant | Oui pour toute ouverture au public | L'inscription réelle est impossible. |
| Tests dépendants du temps | Non | Gêne la fiabilité de la CI, pas la production. |
| Sémantique « Dans le budget » | Non, mais trompeur | À trancher avec la décision 8 avant toute communication auprès de clients. |

Conclusion : **aucune extension fonctionnelle (cartes ou autre) ne doit conduire à recevoir des données réelles avant
la résolution des trois points critiques ci-dessus.** Ils relèvent de la Phase 1 de la V3 (maturité opérationnelle).
