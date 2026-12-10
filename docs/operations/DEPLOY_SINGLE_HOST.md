# Déploiement sur un seul serveur (Oracle Cloud Always Free + DuckDNS)

**Usage : démonstration et pilote avec des données fictives.** Un seul serveur, sans réplique de base de données ni
garantie de disponibilité. Aucune donnée réelle de client tant que le lieu d'hébergement n'est pas validé
juridiquement (REMEDIATION_PLAN.md, point 1). L'architecture cible de production reste PRODUCTION_ARCHITECTURE.md.

Fichiers : `deploy/single-host/` (compose, Caddyfile, scripts).

```
Internet ──443──> Caddy (TLS Let's Encrypt)
                    ├─ /api/*  ──> API Spring Boot (app mobile, jetons bearer)
                    └─ le reste ─> BFF web Next.js (cookies, CSRF, CSP)
                API ──> PostgreSQL 17 (+ pgBackRest) · ClamAV · Mailpit (e-mails, lisibles par tunnel SSH)
```

Mémoire réservée : PostgreSQL 2 Go, API 2 Go, ClamAV 3 Go, web 512 Mo, Caddy 256 Mo, Mailpit 128 Mo, soit ~8 Go
sur les 12 Go du serveur A1 gratuit.

## 1. Créer le serveur (console Oracle Cloud)

1. **Compute > Instances > Create instance**, compartiment par défaut.
   - Image : **Canonical Ubuntu 24.04** (variante aarch64, proposée automatiquement avec la forme Ampere).
   - Forme : **Ampere > VM.Standard.A1.Flex**, **2 OCPU, 12 Go** (le maximum gratuit ; au-delà c'est payant).
   - Réseau : créer un nouveau VCN avec sous-réseau **public**, « Assign a public IPv4 address ».
   - Clé SSH : coller votre **clé publique** (`~/.ssh/id_ed25519.pub`). Ne jamais téléverser de clé privée.
   - Volume de démarrage : 100 Go (le gratuit couvre 200 Go au total).
   - Erreur « Out of host capacity » : réessayer plus tard ou dans un autre domaine de disponibilité.
2. **Adresse IP fixe** : instance > Attached VNICs > IPv4 addresses > passer l'IP publique en **Reserved**.
3. **Ouvrir 80 et 443** : Networking > VCN > Security Lists > Default > Add Ingress Rules : source `0.0.0.0/0`,
   TCP, ports `80` et `443` (et UDP `443` pour HTTP/3, facultatif).
4. Conseillé : passer le compte en **Pay As You Go** et créer une alerte de budget à 1 $ (Billing > Budgets). Les
   ressources Always Free restent gratuites. Sans cela, Oracle peut récupérer une instance jugée inactive (CPU,
   réseau et mémoire sous 20 % pendant 7 jours) ; vérifier dans la documentation Oracle si cette règle s'applique
   encore après le passage en Pay As You Go.

## 2. DuckDNS

Sur https://www.duckdns.org (connexion avec un compte existant), créer un sous-domaine, par exemple
`koraya-demo`, et y saisir l'IP réservée. Le jeton DuckDNS n'est pas nécessaire : l'IP ne change pas.

Vérifier : `nslookup koraya-demo.duckdns.org` doit renvoyer l'IP du serveur.

## 3. Préparer le serveur (une fois)

```bash
ssh ubuntu@<IP>
git clone https://github.com/riter675/Koraya.git && cd Koraya
sudo ./deploy/single-host/setup-server.sh
exit                       # se reconnecter pour le groupe docker
```

Le script : mises à jour (et mises à jour de sécurité automatiques), SSH par clé uniquement, fail2ban, pare-feu
(22/80/443), Docker depuis le dépôt signé de Docker, 4 Go de swap, planification des sauvegardes.

## 4. Secrets et premier déploiement

```bash
cd ~/Koraya/deploy/single-host
./init-secrets.sh koraya-demo.duckdns.org
./deploy.sh
```

`init-secrets.sh` génère `.env` (droits 600) avec des secrets aléatoires. **Copiez ce fichier hors du serveur** (dans
un gestionnaire de mots de passe) : sans `CRYPTO_KEY_K1` et `PGBACKREST_CIPHER_PASS`, les données chiffrées et les
sauvegardes sont illisibles. Le script refuse d'écraser un `.env` existant.

`deploy.sh` met le dépôt à jour, refuse un commit dont la CI GitHub n'est pas au vert, construit le jar et les images
**sur le serveur** (ARM), puis redémarre la pile. Premier déploiement : 10 à 20 minutes. ClamAV télécharge ses
signatures au premier démarrage ; pendant ce temps les téléversements répondent 503 (comportement voulu).

Ensuite : `https://koraya-demo.duckdns.org`. Pour les mises à jour : `./deploy.sh`.

## 5. E-mails

Sans domaine d'envoi, les e-mails (vérification, réinitialisation, invitations) restent dans Mailpit. Pour les lire :

```bash
ssh -L 8025:127.0.0.1:8025 ubuntu@<IP>     # puis ouvrir http://localhost:8025
```

Avec un vrai domaine plus tard : renseigner `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` dans
`.env` (fournisseur transactionnel avec SPF/DKIM), puis `./deploy.sh`.

## 6. Sauvegardes (stockage objet Oracle, 20 Go gratuits)

1. Console : **Storage > Buckets > Create bucket** `koraya-backups` (Standard, privé). Activer le versioning.
2. Créer un utilisateur IAM dédié, avec une politique limitée à ce bucket, puis
   **Profile > Customer secret keys > Generate** (clé d'accès + secret, compatibles S3).
3. Sur le serveur :
   ```bash
   cd ~/Koraya/deploy/single-host
   cp backup.env.example backup.env && chmod 600 backup.env   # remplir namespace, clé, secret
   echo 'PG_ARCHIVE_COMMAND=pgbackrest --stanza=koraya archive-push %p' >> .env
   ./deploy.sh && ./backup.sh full && ./backup.sh check && ./backup.sh info
   ```
Planification (posée par `setup-server.sh`) : différentielle chaque jour à 02:00 UTC, complète le dimanche, WAL
archivés en continu. Journal : `/var/log/koraya-backup.log`. Restauration : DISASTER_RECOVERY.md.

Limite : les sauvegardes sont chez le même fournisseur que le serveur. Acceptable pour une démo ; pour la production,
une copie chez un autre fournisseur est exigée (DISASTER_RECOVERY.md).

## 7. Application mobile

Construire l'application avec `EXPO_PUBLIC_API_URL=https://koraya-demo.duckdns.org` (voir mobile/README.md).

## Variante : un PC exposé par Tailscale Funnel (sans serveur ni domaine)

Gratuit, en attendant un serveur. Le site n'est en ligne que quand le PC est allumé, Docker démarré et Tailscale
connecté. Funnel termine le TLS sur `https://<machine>.<tailnet>.ts.net` et transmet à Caddy en HTTP sur
`127.0.0.1:8088` (`docker-compose.funnel.yml`, `Caddyfile.funnel`) ; aucun port n'est ouvert sur la box.

1. Installer Tailscale, se connecter, puis dans la console Tailscale : **DNS > Enable HTTPS**.
2. Secrets et variante :
   ```bash
   cd deploy/single-host
   ./init-secrets.sh <machine>.<tailnet>.ts.net
   echo 'COMPOSE_FILE=docker-compose.yml;docker-compose.funnel.yml' >> .env   # ':' au lieu de ';' sous Linux
   ./deploy.sh
   ```
3. Ouvrir l'accès public (la première fois, Tailscale donne un lien pour autoriser Funnel sur le tailnet) :
   ```bash
   tailscale funnel --bg 8088          # persistant après redémarrage
   tailscale funnel status
   tailscale funnel --https=443 off    # pour fermer l'accès public
   ```
4. E-mails : Mailpit sur http://127.0.0.1:18025 (le port 8025 reste à la pile de développement).

Adresses clientes : Funnel transmet l'adresse réelle du visiteur dans `X-Forwarded-For` ; Caddy ne fait confiance à
cet en-tête que parce que son port n'écoute que sur la boucle locale. Vérifié : une connexion depuis l'extérieur est
journalisée avec l'IP publique du client, et un `X-Forwarded-For` forgé est ignoré.

## Ce que ce déploiement ne couvre pas

Haute disponibilité, réplique PostgreSQL, clés de chiffrement hors du serveur (OpenBao/KMS, ADR-0022), supervision et
alertes (OBSERVABILITY.md), e-mails réels, copie des sauvegardes chez un autre fournisseur.
