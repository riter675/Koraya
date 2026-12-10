# KORAYA V3 — Maturité opérationnelle (Phase 1)

Date : 10 décembre 2026. Branche `feature/koraya-v3`.

Ce document répond à la section 5 du cahier V3. **L'architecture actuelle (un PC personnel exposé par Tailscale Funnel)
n'est pas une architecture de haute disponibilité et ne doit pas être présentée comme telle.**

## 1. Incident constaté pendant cette phase

| Élément | Constat |
|---|---|
| Début | 10/12/2026 vers 21:03 UTC. Le journal de Docker Desktop (`com.docker.backend.exe.log`) s'arrête à 21:02:47 sans message d'arrêt. |
| Détection | 22:00 UTC, **par hasard** : des tests d'intégration échouaient faute de Docker. Aucune alerte n'a été émise. |
| Effet | Site public en erreur 502 (Tailscale répond, mais plus rien derrière). |
| Rétablissement | Docker Desktop relancé à la main. Les conteneurs sont repartis seuls (politique de redémarrage). Site de nouveau en 200 à 22:00:48 UTC. |
| Durée | **Environ 58 minutes** d'indisponibilité. |
| Cause | Indéterminée : arrêt brutal de Docker Desktop (plantage ou fermeture externe). |
| Perte de données | Aucune constatée (la base ne contient pas de données métier). |

Cet incident illustre trois des écarts de la matrice ci-dessous : hôte unique, absence de supervision externe, Docker
Desktop sur un poste de travail.

## 2. Matrice

| Domaine | État actuel | Risque | Action | Preuve attendue |
|---|---|---|---|---|
| Hébergement | PC personnel, Docker Desktop, Tailscale Funnel | Coupure à chaque arrêt, mise à jour ou plantage du PC (constaté : 58 min) | Serveur Linux dédié hors du poste de développement (§3) | Service disponible avec le PC éteint |
| Disponibilité | Un seul hôte, aucune redondance | Toute panne matérielle arrête le service | Pilote : un hôte + restauration rapide ; production : deux instances et base répliquée (`PRODUCTION_ARCHITECTURE.md`) | Objectif de disponibilité écrit ; restauration chronométrée |
| Sauvegardes | Outillage pgBackRest prêt, **non configuré** (pas de `backup.env`) | Perte totale des données | Stockage objet externe avec verrouillage (Object Lock), complète hebdomadaire et différentielle quotidienne, archivage WAL | `pgbackrest info` avec sauvegardes datées |
| Restauration | Exercice réussi en laboratoire le 09/12 (`DISASTER_RECOVERY.md` §6.1), jamais en conditions réelles | Sauvegardes inutilisables découvertes trop tard | Restaurer la production dans un environnement isolé, puis chaque mois | Rapport daté : durée, comptages comparés |
| Supervision | Métriques Prometheus et règles d'alerte présentes, mais aucun destinataire ; pas de sonde externe | Panne non détectée (constaté) | Sonde externe toutes les minutes + alertes vers un téléphone | Alerte reçue lors d'une coupure simulée |
| Routage des alertes | Aucun | Idem | Alertmanager vers e-mail et messagerie | Alerte de test reçue |
| E-mail | Mailpit local : aucun e-mail ne sort | Inscription réelle impossible | Domaine + fournisseur transactionnel, SPF, DKIM, DMARC | E-mail de vérification reçu sur une boîte externe |
| Secrets | `.env` sur le PC (mots de passe, secret de session, clés de chiffrement) | Compromission du poste = compromission de tout | Secrets hors du poste de développement, accès restreint, rotation documentée | Inventaire et rotation testée |
| Gestion des clés | Fournisseur `local` : clés de chiffrement des clés en mémoire, lues dans l'environnement. Adaptateur OpenBao/Vault prêt et testé (ADR-0022) | Les clés et les données sont sur la même machine | KMS ou OpenBao, `CRYPTO_PROVIDER=transit` | Démarrage avec le fournisseur `transit` ; rotation exécutée |
| TLS | Let's Encrypt via Tailscale, valide jusqu'au 10/03/2027, HSTS | Domaine en `ts.net` lié à un compte personnel | Domaine propre ; TLS automatique (Caddy, déjà configuré) | Certificat sur le domaine KORAYA |
| Incidents | `INCIDENT_RESPONSE.md` rédigé ; volet juridique (*Counsel*) ouvert | Notification hors délai | Compléter le volet juridique ; journal d'incidents | Exercice sur table |
| Journaux d'audit | En ajout seul, couverture vérifiée par test (`AuditCoverageIT`) | Faible | Exporter le journal hors de l'hôte | Copie externe datée |
| Surveillance des erreurs | Logs JSON structurés dans le conteneur, rotation Docker | Erreurs invisibles | Centralisation (Loki ou équivalent) + alerte sur taux d'erreurs 5xx | Tableau et alerte |
| Versions et rollback | Déploiement conditionné à la CI ; images reconstruites sur l'hôte ; pas de registre ni d'image étiquetée | Retour arrière lent | Images étiquetées par SHA dans un registre ; procédure de retour arrière | Rollback chronométré |
| Montée en charge | Mesures du 09/12 sur poste de travail (54 req/s en lecture mixte) | Inconnues sur la machine cible | Rejouer `deploy/load` sur l'hôte retenu | Rapport de charge |
| Fichiers | Justificatifs chiffrés en base (ADR-0021), ClamAV actif en production | Faible | Inclus dans les sauvegardes de la base | Restauration incluant un justificatif |
| Continuité | Aucun plan au-delà de la restauration | Arrêt prolongé | Plan de continuité minimal : qui, comment, en combien de temps | Document validé |
| Données réelles | Non autorisées (IPDCP) | Non-conformité | Avis juridique, y compris sur la localisation de l'hébergement (§3) | Avis écrit |

## 3. Options d'hébergement

Les prix ci-dessous viennent de recherches faites le 10/12/2026, souvent sur des sites tiers. **Ils doivent être
confirmés sur les pages officielles avant toute décision.** HT = hors taxes.

| Option | Contenu | Coût mensuel indicatif | Points forts | Limites |
|---|---|---|---|---|
| **A. Serveur virtuel en Europe** (ex. Hetzner CAX21 : 4 vCPU Arm, 8 Go) | Pile actuelle (`deploy/single-host`) sur Linux, sauvegardes vers stockage objet | Serveur ~10,49 € HT ([Stackrates](https://stackrates.ai/hosting/hetzner/), hausse de juin 2026 : [Northflank](https://northflank.com/blog/hetzner-cloud-server-price-increases)) ; stockage Backblaze B2 ~6,95 $/To ([Backblaze](https://www.backblaze.com/cloud-storage/pricing)), quelques centimes pour nos volumes ; e-mail Brevo gratuit jusqu'à 300/jour ([Brevo](https://www.brevo.com/pricing/)) ; domaine ~1 €/mois. **Total ≈ 15 à 25 €/mois** | Rapide à mettre en place (le script de déploiement existe), coût faible, quitte le PC | Toujours un seul hôte ; données hors du Togo : **question juridique** (transferts au sens de la loi togolaise sur les données personnelles et de l'IPDCP) |
| **B. Cloud privé à Lomé** (Lomé Data Centre, offre SIN / ST Digital lancée le 26/05/2026) | Même pile, hébergée au Togo | **Non publié, sur devis** ([Techs Togo](https://techs.tg/2026/05/28/togo-le-lome-data-center-lance-la-location-de-cloud-prive/), [Connecting Africa](https://www.connectingafrica.com/data-centers/togo-s-sin-st-digital-to-deploy-cloud-services-at-lom-data-center)) | Données sur le sol national ; argument commercial et réglementaire | Prix, API, stockage objet et support à vérifier ; certification Tier III annoncée, statut à confirmer |
| **C. Architecture de production** (`PRODUCTION_ARCHITECTURE.md`) | Deux instances, PostgreSQL géré avec réplica, gestionnaire de secrets, registre | Ordre de grandeur **150 à 400 €/mois** (estimation non vérifiée) | Vraie disponibilité | Prématuré tant qu'il n'y a pas de clients |

**Recommandation :**
1. **Tout de suite**, l'option A pour un environnement de démonstration et de pré-production, **avec des données
   synthétiques uniquement**. Elle règle la coupure liée au PC, les sauvegardes, l'e-mail et la supervision.
2. **En parallèle**, une demande de devis à l'option B et la question juridique sur la localisation. La réponse
   décidera où iront les données réelles du pilote.
3. L'option C au moment d'un engagement client, ou avant toute activité cartes (Phase 5 et suivantes).

## 4. Ce qui a été fait pendant cette phase

| Changement | Preuve |
|---|---|
| Revue Phase 0 commitée | `4fdc755` |
| Backoff de l'outbox : « equal jitter » (délai dans [exp/2, exp]). Une nouvelle tentative de webhook n'est plus jamais immédiate. Avant : délai possible proche de zéro | `5bcd2ce` ; `OutboxBackoffTest` (2 000 tirages par cas) |
| Tests dépendants du temps rendus déterministes (`DeveloperPlatformIT`) | 3 exécutions consécutives vertes des tests concernés |
| Scénarios Playwright pour le lot B (sources, comptes, catégories, révision de budget, historique) | `4a92e3e` ; suite end-to-end locale **17 / 17** |
| Défaut d'accessibilité corrigé : sources archivées sous le contraste AA (relevé par axe) | `4a92e3e` |
| Incident de production documenté (§1) | Ce document |

## 5. Décision et suite

**10/12/2026 : option A retenue** (VPS en Europe, données fictives uniquement). Le kit de déploiement est prêt pour
Hetzner et testé localement (`/healthz`, sauvegarde S3 chiffrée, restauration automatisée, heartbeat, SMTP chiffré
obligatoire). Les comptes à créer sont listés dans `HOSTING_SETUP_CHECKLIST.md`.

## 6. Ce qui demande votre action

Je ne crée pas de compte ni ne souscris de service à votre place. Chaque point suppose une inscription, une
acceptation de conditions ou un paiement de votre part.

1. **Choix d'hébergement** (A, B, ou A puis B) et budget mensuel.
2. **Comptes à créer** (par vous) : hébergeur ; stockage objet avec Object Lock ; fournisseur d'e-mails
   transactionnels ; sonde de disponibilité ; nom de domaine.
3. **Avis juridique** sur la localisation des données et les transferts hors du Togo.

Une fois ces accès disponibles, je peux configurer le déploiement, les sauvegardes et la restauration de test,
l'envoi d'e-mails (SPF, DKIM, DMARC) et les alertes, et en apporter les preuves.
