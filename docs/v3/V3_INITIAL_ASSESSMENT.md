# KORAYA — Évaluation initiale de la V3 (Phase 0)

Date : 10 décembre 2026. Ce document s'appuie sur `V2_ACCEPTANCE_REVIEW.md` (même dossier). Il ne contient aucune
étude de marché, réglementaire ou de partenaires : ces travaux appartiennent aux phases 2 et 3, après validation.

## 1. Synthèse

KORAYA dispose d'un **socle technique solide** pour le pilotage financier (pilier A) :
- monolithe modulaire Kotlin/Spring ;
- PostgreSQL avec RLS sur toutes les tables de tenant et un rôle d'exécution au moindre privilège vérifié au démarrage ;
- audit en ajout seul avec couverture testée ;
- contrat OpenAPI et deux clients générés ;
- 296 tests (221 backend, 49 web, 26 mobile), 12 scénarios end-to-end et une CI à 7 jobs.

Trois éléments ne sont **pas** au niveau d'un service ouvert à des clients :

1. **l'exploitation** : un seul hôte sur un PC personnel, sans sauvegarde de production, sans e-mail sortant, sans
   supervision externe ;
2. **la V2 elle-même** : 2 lots sur 8 réalisés, et un cahier V2 reçu tronqué (critères d'acceptation incomplets) ;
3. **la validation externe** : aucun utilisateur réel, aucun avis juridique, aucun audit de sécurité indépendant.

La V3 vise des cartes émises par des partenaires habilités. Ce changement de nature est profond : KORAYA passerait
d'un outil qui **lit** des données financières à une plateforme qui **pilote des instruments de paiement réels**, avec
des obligations de disponibilité, de support, de KYC/KYB, de gestion des contestations et de sécurité (PCI DSS)
d'un autre ordre. **L'état actuel ne permet pas d'aborder la Phase 5 (développement cartes).** Il permet en revanche
de mener dès maintenant les phases documentaires 2 et 3, en parallèle de la Phase 1.

## 2. Acquis à préserver

| Acquis | Pourquoi il compte pour la V3 |
|---|---|
| RLS + rôle d'exécution vérifié (ADR-0020) | Le cloisonnement B2B/B2C exigé pour les cartes personnelles s'appuiera sur le même mécanisme. |
| Outbox transactionnelle, idempotence, webhooks signés sortants | Base réutilisable pour une « webhook inbox » fournisseur (signature, rejeu, déduplication, désordre). |
| Concurrence optimiste (`If-Match`), historique des révisions | Indispensable pour plafonds et contrôles de cartes modifiés par plusieurs administrateurs. |
| Règle des quatre yeux sur les dépenses, budgets avec verrouillage | Point d'ancrage naturel des dépenses par carte. |
| Discipline « un import n'est jamais un solde vérifié » | Se transpose directement : une autorisation de carte n'est pas une transaction réglée. |
| Chiffrement par enveloppe (ADR-0021), aucun PAN ni CVV stocké | Doit rester vrai : la V3 doit s'appuyer sur la tokenisation du partenaire. |
| Charte graphique et design system | À préserver (`docs/frontend/DESIGN_SYSTEM.md`). |

## 3. Préparation par phase V3

| Phase | Prête à démarrer ? | Conditions |
|---|---|---|
| 0 — Validation V2 | Faite (ce document) | Attend votre validation |
| 1 — Maturité opérationnelle | **Oui** | Décision d'hébergement et budget mensuel (voir §5) |
| 2 — Étude marché et business case | **Oui (documentaire)** | Recherche sur sources publiques ; les données non publiques des concurrents seront marquées comme hypothèses. Vos informations terrain (prospects, prix constatés) amélioreraient fortement la qualité. |
| 3 — Réglementaire et partenaires | **Oui (documentaire)**, conclusions limitées | Je peux analyser l'Instruction BCEAO n°001-01-2024 et les textes officiels disponibles, et préparer les questions aux partenaires. Je ne peux ni prouver l'agrément d'un partenaire sans document, ni rendre d'avis juridique : un juriste UEMOA est indispensable. |
| 4 — Conception technique cartes | Non | Dépend du partenaire retenu : le cycle de vie, les contrôles et les événements doivent suivre son contrat réel. |
| 5 — Business Cards en sandbox | Non | Phases 1 à 4 validées, accès sandbox d'un partenaire. |
| 6 — Pilote | Non | Contrats, autorisations, support, procédures d'incident, arrêt d'urgence. |
| 7 — Cartes personnelles | Non | Après Business Cards validées (règle du cahier). |
| 8 — Extension UEMOA | Non | Étude pays par pays. |

## 4. Écarts à combler avant toute activité cartes (aperçu de la Phase 1)

| Domaine | État actuel | Risque | Action proposée | Preuve attendue |
|---|---|---|---|---|
| Hébergement | PC personnel, hôte unique | Coupure dès que le PC s'éteint ; aucune séparation production / développement | Serveur dédié ou VPS hors du poste de développement ; à terme deux zones | Service joignable PC éteint ; procédure de redémarrage automatique |
| Sauvegardes | Non configurées en production | Perte totale des données | Configurer `backup.env` vers un stockage objet externe avec versionnement ; planifier full + diff | `pgbackrest info` montrant des sauvegardes datées |
| Restauration | Exercice en laboratoire seulement | Sauvegardes inutilisables découvertes trop tard | Restauration réelle de la production dans un environnement isolé, puis à intervalle régulier | Rapport daté avec comptages comparés |
| E-mail | Mailpit local | Inscription réelle impossible | Domaine d'envoi + fournisseur SMTP (SPF, DKIM, DMARC) | E-mail de vérification reçu sur une boîte externe |
| Supervision | Métriques internes, pas d'alerte externe | Panne non détectée | Sonde externe + routage d'alertes vers un téléphone | Alerte reçue lors d'une coupure simulée |
| Secrets | `.env` sur le PC | Fuite si le poste est compromis | Gestionnaire de secrets ou fichiers chiffrés hors du poste de développement | Inventaire des secrets et procédure de rotation testée |
| CI | 2 tests dépendants du temps | CI rouge au hasard | Rendre l'horloge injectable dans ces tests | 10 exécutions consécutives vertes |
| Couverture E2E | Lot B non couvert | Régression d'écran non détectée | Scénarios Playwright pour sources, catégories, budgets | Job end-to-end vert |
| Données réelles | Non autorisées (IPDCP) | Non-conformité | Avis juridique, déclaration éventuelle | Avis écrit |

Le détail fera l'objet de `V3_OPERATIONAL_READINESS.md` et `V3_SECURITY_GAPS.md` en Phase 1.

## 5. Décisions qui vous reviennent

1. **Valider ou corriger cette revue** (condition pour passer à la suite).
2. **La V2 restante** : terminer les lots C à H avant la V3, les intégrer à la V3, ou en abandonner certains ? Ma
   recommandation : faire la Phase 1 d'abord (elle est bloquante pour tout), puis les lots C (import) et D
   (rapprochement), qui renforcent le pilier A que les cartes réutiliseront. Les lots E à H peuvent être réévalués à la
   lumière de la V3.
3. **Décision 8** (sémantique engagé / consommé des budgets) : elle conditionne aussi la future affectation des
   dépenses de cartes aux budgets.
4. **Hébergement** : accepter un coût mensuel (ordre de grandeur à chiffrer en Phase 1) pour quitter le PC personnel.
5. **Moyens externes** : un juriste spécialisé services de paiement UEMOA, et des contacts de partenaires potentiels
   (banque émettrice, processeur). Sans eux, les phases 3 à 6 restent théoriques.
6. **La fin du cahier V2** (section 8 et suivantes), si elle contient des critères d'acceptation.

## 6. Ce que je n'ai pas pu vérifier

- Le fonctionnement iOS de l'application mobile (aucun appareil ni simulateur iOS disponible ici).
- La restauration d'une sauvegarde de production (il n'en existe aucune).
- La résistance réelle à la charge du PC hôte (les mesures de performance datent du 09/12 en local).
- Toute question de conformité juridique ou PCI : hors du champ d'une revue logicielle.
