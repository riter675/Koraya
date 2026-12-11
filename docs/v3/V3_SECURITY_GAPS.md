# KORAYA V3 — Écarts de sécurité (Phase 1)

Date : 10 décembre 2026. Revue des domaines de la section 16 du cahier V3, faite à partir du code de `feature/koraya-v3`,
de la production et des documents existants (`docs/security/SECURITY_HARDENING.md`,
`docs/engineering/REMEDIATION_PLAN.md`).

Ce document décrit un état technique. **Il n'établit aucune conformité** (OWASP ASVS, PCI DSS, BCEAO, protection des
données) : seules une évaluation formelle et des personnes qualifiées le peuvent.

Échelle de priorité :
- **P0** : avant toute donnée réelle ;
- **C** : avant tout travail sur les cartes (Phase 5) ;
- **P1** : prochainement ;
- **P2** : sur déclencheur.

## 1. Synthèse

**Points solides, vérifiés :**
- cloisonnement par RLS sur les 23 tables de tenant, rôle d'exécution au moindre privilège vérifié au démarrage, y
  compris en production ;
- audit en ajout seul ;
- chiffrement par enveloppe des données sensibles ;
- protection SSRF et DNS rebinding des webhooks sortants ;
- cookies de session HttpOnly derrière un BFF, CSP stricte ;
- Argon2id avec verrouillage progressif ;
- protection contre l'injection de formules dans les exports ;
- jeton mobile dans le stockage sécurisé de l'appareil ;
- Gitleaks et Trivy en CI.

**Écarts nouveaux relevés par cette revue :**

| # | Écart | Pourquoi il compte | Priorité |
|---|---|---|---|
| N1 | **La double authentification est facultative pour tous les rôles**, y compris propriétaire, administrateur et responsable financier. Aucune politique d'organisation ne l'impose (aucune occurrence dans `organizations/` ni `authorization/`). | Un mot de passe volé suffit pour approuver des dépenses, gérer les membres, créer des clés d'API. Pour des cartes, il permettrait de modifier plafonds et contrôles. | **Traité le 11/12/2026** : politique d'organisation « double authentification obligatoire » (tous les membres, pas seulement les rôles privilégiés : plus simple à expliquer, et l'opérateur saisit aussi des données). Activable par un propriétaire ou un administrateur lui-même vérifié (sinon 409 `MFA_REQUIRED_TO_ENFORCE`) ; un membre non conforme reçoit 403 `MFA_REQUIRED_BY_ORGANIZATION` et un écran qui l'envoie l'activer. Migration V17, test `MfaPolicyIT`. |
| N2 | **Aucun délai d'inactivité de session** : la session dure 30 jours (`sessionTtl`), le jeton d'accès 15 minutes, mais rien ne coupe une session inactive (`last_seen_at` n'est jamais utilisé comme limite). | Un poste resté ouvert garde l'accès jusqu'à 30 jours. | **Traité le 11/12/2026** : une session sans requête depuis 1 heure (`SESSION_IDLE_TIMEOUT`, NIST SP 800-63B-4 AAL2) est refusée, puis révoquée au rafraîchissement suivant (motif `IDLE_TIMEOUT`, événement d'audit `auth.session.idle_timeout`). Tests dans `AuthenticationIT`. |
| N3 | **Aucune réception de webhooks entrants** : seuls des webhooks sortants existent. | Les événements d'un émetteur de cartes (autorisations, refus, contestations) devront être authentifiés, dédupliqués et ordonnés. Construction à faire, pas un défaut actuel. | **C** |
| N4 | **Clés de chiffrement sur le même hôte que les données** en production (fournisseur `local`, `.env` du PC). | La compromission du PC expose données et clés ensemble. | P0 |
| N5 | **Secrets de production dans un fichier `.env` sur un poste de travail** (aussi poste de développement). | Surface d'attaque large (navigateur, outils, extensions). | P0 |

## 2. Revue par domaine

| Domaine | État | Écart | Priorité |
|---|---|---|---|
| Authentification | Argon2id, porte de calcul bornée (503 `AUTH_BUSY`), verrouillage progressif, réponses identiques pour un compte inconnu | Pas de vérification des mots de passe compromis (décision produit : envoi de préfixes de hash à un tiers) | P2 |
| MFA | TOTP avec QR code, codes de secours, désactivation auditée | N1 : facultative pour tous | **C** |
| Sessions | Jetons côté serveur, cookie HttpOnly `SameSite=Lax`, rotation du refresh avec détection de rejeu, révocation par l'utilisateur | N2 : pas de délai d'inactivité | P1 / **C** |
| RLS et cloisonnement | 23 tables, politiques vérifiées ; `TenantIsolationIT` (≥ 60 sondes par chemin, ≥ 30 IDOR) ; contrôle des privilèges au démarrage | Pas de `FORCE ROW LEVEL SECURITY` : acceptable tant que le contrôle de démarrage reste actif ; à garder obligatoire en production | — |
| Autorisations | 7 rôles, permissions par route, règle des quatre yeux sur les dépenses | La séparation administrateur / titulaire de carte et B2B / B2C reste à concevoir (V3 §9.2, §10.3) | **C** |
| Webhooks sortants | Signés, port 443 seul, SSRF et DNS rebinding bloqués, désactivation après 50 échecs, backoff (corrigé : plus de nouvelle tentative immédiate) | — | — |
| Webhooks entrants | Inexistants | N3 | **C** |
| Clés d'API | Affichées une fois, permissions ⊆ celles du créateur, débit limité par clé, révocation immédiate | Limiteur à fenêtre fixe (jusqu'à 2× la limite à cheval sur deux fenêtres) | P2 |
| Secrets | Aucun dans le dépôt (Gitleaks, historique complet) ; secrets jetables en CI | N5 | P0 |
| Chiffrement | Enveloppe AES-GCM liée à la ligne, rotation des deux niveaux, ré-chiffrement | N4 ; adaptateur Transit prêt, non exploité | P0 |
| Rotation des clés | Mécanisme testé (`KeyManagementIT`) | Jamais exécutée en production | P1 |
| Journaux applicatifs | JSON structuré ; pas de journalisation des corps de requête | Pas de centralisation ni de conservation hors de l'hôte | P1 |
| Journal d'audit | Ajout seul, refus UPDATE/DELETE au rôle d'exécution, couverture testée | Pas de copie externe | P1 |
| Exports | CSV : formules neutralisées (CWE-1236) ; XLSX : cellules texte, précision exacte | — | — |
| Fichiers | Justificatifs chiffrés en base, types limités, empreinte SHA-256, ClamAV actif en production | — | — |
| Notifications | E-mails et pushs sans donnée financière sensible (exigence V2) | Pas d'e-mail sortant réel (exploitation) | P0 |
| Mobile | Refresh dans le stockage sécurisé (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), déverrouillage biométrique | Pas d'analyse MASVS ; iOS non testé | P1 |
| Incidents | `INCIDENT_RESPONSE.md` ; volet juridique ouvert | Aucune supervision n'aurait détecté l'incident du 10/12 | P0 |
| Fraude | Hors périmètre aujourd'hui (aucun mouvement d'argent) | Indispensable avec des cartes : règles, surveillance, contestations, en lien avec le partenaire | **C** |
| Chaîne d'approvisionnement | Dépendances verrouillées, images épinglées par empreinte, Trivy bloquant | Pas de bot de mise à jour (décision en attente : compte bot) | P1 |
| Contrôles externes | Aucun test d'intrusion ni audit indépendant | Indispensable avant données réelles et avant cartes | P0 / **C** |
| Bordure réseau | Caddy, en-têtes stricts, surfaces techniques fermées | Pas de WAF ni de limite de taille de requête en bordure | P1 |

## 3. Données de carte (préparation de la V3)

Aujourd'hui, KORAYA ne stocke, ne transmet et ne traite **aucune** donnée de carte (pas de PAN, pas de CVV). Le
périmètre PCI DSS actuel est donc nul, sous réserve de confirmation par une personne qualifiée.

Pour rester le plus éloigné possible du périmètre PCI une fois les cartes intégrées :
- n'utiliser que des jetons et des identifiants de carte du partenaire ;
- afficher le PAN ou le CVV, si nécessaire, uniquement via un composant hébergé par le partenaire (iframe ou SDK), jamais
  via les serveurs de KORAYA ;
- exclure les numéros de carte des journaux par un filtre de motifs testé ;
- faire déterminer le périmètre exact avec le partenaire et un évaluateur qualifié (QSA).

## 4. Ordre de traitement proposé

1. **P0, avec l'hébergement (Phase 1)** : N4, N5, supervision et e-mail, puis test d'intrusion externe une fois
   l'environnement en place.
2. **P1 (peu coûteux, sans dépendance externe)** : N1 sous forme d'une politique d'organisation (« MFA obligatoire
   pour les rôles privilégiés »), puis N2 (délai d'inactivité configurable). Ces deux changements touchent
   l'authentification : ils seront proposés en lot dédié, avec tests et revue.
3. **C** : webhooks entrants (N3), modèle de fraude et séparation des rôles cartes, dans la conception de la Phase 4.
