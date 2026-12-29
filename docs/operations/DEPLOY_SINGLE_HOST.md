# Déploiement sur un seul serveur (VPS en Europe)

**Usage : démonstration et pré-production avec des données fictives.** Un seul serveur, sans réplique de base de
données : ce n'est **pas** une architecture de haute disponibilité. Aucune donnée réelle de client tant que le lieu
d'hébergement n'est pas validé juridiquement (REMEDIATION_PLAN.md, point 1 ; V3_OPERATIONAL_READINESS.md §3).
L'architecture cible de production reste PRODUCTION_ARCHITECTURE.md.

Fichiers : `deploy/single-host/` (compose, Caddyfile, scripts). Liste des comptes à créer et des valeurs à reporter :
`docs/v3/HOSTING_SETUP_CHECKLIST.md`.

```
Internet ──443──> Caddy (TLS Let's Encrypt, domaine KORAYA)
                    ├─ /healthz ─> disponibilité de l'API et de la base (sonde externe)
                    ├─ /api/*   ─> API Spring Boot (app mobile, jetons bearer)
                    └─ le reste ─> BFF web Next.js (cookies, CSRF, CSP)
                API ──> PostgreSQL 17 (+ pgBackRest ──> Backblaze B2, chiffré) · ClamAV
                API ──> relais SMTP (Brevo, STARTTLS obligatoire)
```

Mémoire réservée (plafonds) : PostgreSQL 2 Go, API 2 Go, ClamAV 3 Go, web 512 Mo, Caddy 256 Mo, Mailpit 128 Mo,
soit ~8 Go. Toutes les images existent en arm64 et en amd64 (vérifié le 10/12/2026).

Serveur conseillé : **Hetzner Cloud CAX21** (Arm, 4 vCPU, 8 Go, 80 Go) ; CAX31 (16 Go) si la mémoire est juste.
Les plafonds ci-dessus ne sont pas des consommations : ClamAV en utilise en pratique 1 à 1,5 Go.

## 1. Créer le serveur (console Hetzner Cloud)

1. **Créer un projet** `koraya`, puis **Security > SSH keys** : coller votre **clé publique**
   (`~/.ssh/id_ed25519.pub`). Ne jamais téléverser de clé privée.
2. **Firewalls > Create firewall** `koraya-web` : entrées TCP 22 (idéalement limité à votre IP), TCP 80, TCP 443,
   UDP 443. Aucune autre entrée.
3. **Servers > Add server** :
   - Emplacement : Falkenstein, Nuremberg ou Helsinki (UE).
   - Image : **Ubuntu 24.04**. Type : **Shared vCPU > Arm64 > CAX21**.
   - Réseau : IPv4 publique + IPv6. SSH key : la vôtre. Firewall : `koraya-web`.
   - Sauvegardes Hetzner : facultatives. Elles ne remplacent pas pgBackRest (même fournisseur, pas de restauration
     à un instant précis).
4. Noter l'adresse IPv4 (et IPv6).

## 2. Domaine

Chez votre registraire, créer pour le sous-domaine choisi (par exemple `app.<domaine>`) :

| Type | Nom | Valeur |
|---|---|---|
| A | `app` | IPv4 du serveur |
| AAAA | `app` | IPv6 du serveur (facultatif) |

Vérifier : `nslookup app.<domaine>` renvoie l'IP du serveur. Les enregistrements e-mail sont au §5.

## 3. Préparer le serveur (une fois)

```bash
ssh root@<IP>                              # Hetzner : premier accès en root, par clé
adduser --disabled-password --gecos "" koraya && usermod -aG sudo koraya
rsync --archive --chown=koraya:koraya ~/.ssh /home/koraya
passwd koraya                              # mot de passe utilisé par sudo uniquement (SSH reste par clé)
exit
ssh koraya@<IP>
git clone https://github.com/riter675/Koraya.git && cd Koraya
sudo ./deploy/single-host/setup-server.sh
exit                                       # se reconnecter pour le groupe docker
```

Le script : mises à jour (et mises à jour de sécurité automatiques, redémarrage à 04:00 UTC si nécessaire), SSH par
clé uniquement et sans root, fail2ban, pare-feu (ufw : 22/80/443), Docker depuis le dépôt signé de Docker, 4 Go de
swap, planification des sauvegardes.

## 4. Secrets et premier déploiement

```bash
cd ~/Koraya/deploy/single-host
./init-secrets.sh app.<domaine>
./deploy.sh
```

`init-secrets.sh` génère `.env` (droits 600) avec des secrets aléatoires. **Copiez ce fichier dans votre
gestionnaire de mots de passe, hors du serveur** : sans `CRYPTO_KEY_K1` et `PGBACKREST_CIPHER_PASS`, les données
chiffrées et les sauvegardes sont illisibles. Le script refuse d'écraser un `.env` existant.

`deploy.sh` met le dépôt à jour, refuse un commit dont la CI GitHub n'est pas au vert, construit le jar et les images
**sur le serveur**, puis redémarre la pile. Premier déploiement : 10 à 20 minutes. ClamAV télécharge ses signatures au
premier démarrage ; pendant ce temps les téléversements répondent 503 (comportement voulu).

Vérifier : `https://app.<domaine>` s'affiche et `https://app.<domaine>/healthz` répond `{"status":"UP"}`.

## 5. E-mails (Brevo)

1. Dans Brevo : **Senders, Domains & Dedicated IPs > Domains > Add a domain**, saisir votre domaine, puis créer chez
   le registraire **exactement** les enregistrements affichés (code de vérification Brevo, DKIM). Ne pas les recopier
   d'un guide : Brevo les génère pour votre compte.
2. DMARC, d'abord en observation :
   `TXT _dmarc  "v=DMARC1; p=none; rua=mailto:dmarc@<domaine>"`. Passer à `p=quarantine` après deux semaines de
   rapports propres.
3. **SMTP & API > SMTP** : noter l'identifiant SMTP et créer une **clé SMTP** (pas une clé d'API).
4. Sur le serveur, ajouter à `.env` puis `./deploy.sh` :
   ```
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_USER=<identifiant SMTP Brevo>
   SMTP_PASSWORD=<clé SMTP>
   SMTP_AUTH=true
   SMTP_STARTTLS=true
   MAIL_FROM=no-reply@<domaine>
   ```

L'API **refuse de démarrer** si un identifiant SMTP est configuré sans `SMTP_STARTTLS=true` et `SMTP_AUTH=true` : le
mot de passe du relais et les e-mails ne circulent jamais en clair (`SmtpTransportCheck`).

Vérifier : créer un compte avec une adresse externe ; l'e-mail de vérification arrive, et ses en-têtes montrent
`dkim=pass` et `dmarc=pass`.

### 5 bis. Sans domaine : un compte Gmail dédié (gratuit)

Tant qu'il n'y a pas de domaine, un compte Gmail réservé à KORAYA est l'option gratuite qui arrive le mieux en boîte
de réception : les messages partent réellement de Gmail, donc SPF et DMARC sont alignés. Limite indicative d'environ
500 messages par jour (à vérifier auprès de Google), largement assez pour les inscriptions, invitations et
réinitialisations. Les e-mails sont envoyés depuis l'adresse Gmail elle-même.

1. Créer un compte Gmail dédié (pas une adresse personnelle), par exemple `koraya.notifications@gmail.com`.
2. Sur ce compte : **Sécurité → Validation en deux étapes** (obligatoire), puis **Mots de passe des applications** →
   créer un mot de passe nommé « KORAYA » (16 lettres).
3. Sur l'hôte, dans `deploy/single-host` : `./configure-gmail.sh`. Le script demande l'adresse et le mot de passe
   d'application (saisie masquée), envoie un e-mail de test à cette adresse, puis écrit `SMTP_*` et `MAIL_FROM` dans
   `.env` (copie de l'ancien fichier en `.env.bak-*`) et redémarre l'API.
4. Vérifier : « Mot de passe oublié » avec votre propre compte doit livrer un e-mail en moins d'une minute.

Retour à Mailpit (aucun e-mail ne sort) : `./configure-gmail.sh --revert`. Le jour où un domaine existe, passer à
Brevo (section 5) pour envoyer depuis `noreply@<domaine>`.

## 6. Sauvegardes (Backblaze B2)

1. Dans B2 : **Create a bucket** `koraya-backups-<suffixe>` (noms uniques au niveau mondial), **privé**,
   **Object Lock activé**, rétention par défaut **7 jours** (mode Governance). Noter l'endpoint affiché
   (`s3.<région>.backblazeb2.com`). *Lifecycle* : garder les anciennes versions 14 jours, sinon les sauvegardes
   expirées par pgBackRest restent stockées comme versions masquées.
2. **Application Keys > Add a new application key** : accès **à ce seul bucket**, lecture et écriture.
3. Sur le serveur :
   ```bash
   cd ~/Koraya/deploy/single-host
   cp backup.env.example backup.env && chmod 600 backup.env   # bucket, endpoint, région, clé, secret
   echo 'PG_ARCHIVE_COMMAND=pgbackrest --stanza=koraya archive-push %p' >> .env
   docker tag koraya/postgres-backup:local koraya/postgres-backup:before-backups   # retour en arrière
   docker compose build postgres
   docker compose up -d --no-deps --wait postgres      # redémarre la base seule : courte coupure
   ./backup.sh full && ./backup.sh info
   ./restore-test.sh
   ```

**Ne pas passer par `deploy.sh` pour activer les sauvegardes** : il reconstruit aussi l'API et le site à partir de la
branche extraite et les met en production.

Retour en arrière : retirer `PG_ARCHIVE_COMMAND` de `.env`, renommer `backup.env`, puis
`docker tag koraya/postgres-backup:before-backups koraya/postgres-backup:local` et
`docker compose up -d --no-deps --wait postgres`. Les données ne sont pas touchées.

Les sauvegardes sont **chiffrées avant l'envoi** (`PGBACKREST_CIPHER_PASS`) : Backblaze ne voit pas les données.
Planification (posée par `setup-server.sh`) : différentielle chaque jour à 02:00 UTC, complète le dimanche, WAL
archivés en continu. Journal : `/var/log/koraya-backup.log`.

`restore-test.sh` restaure la dernière sauvegarde et les WAL archivés depuis le bucket dans des ressources jetables
(`koraya-restore-test-*`), démarre la copie **sans archivage**, puis compare le nombre exact de lignes de chaque
table avec la base en ligne, et affiche la durée. Les tables `UNLOGGED` (`rate_limit_window`, compteurs éphémères)
sont exclues : PostgreSQL ne les sauvegarde jamais. À lancer après la première sauvegarde, puis chaque mois.

Testé le 10/12/2026 contre un serveur S3 local en TLS (SeaweedFS) : sauvegarde complète et différentielle, archivage
WAL, restauration de 2 000 lignes dont 1 000 présentes uniquement dans les WAL archivés, copie prête en 10 s ; une
écriture non encore archivée est bien signalée comme écart. **Pas encore exécuté contre Backblaze B2** : ce sera la
preuve à produire au premier déploiement.

## 7. Supervision

| Quoi | Outil | Réglage |
|---|---|---|
| Site et API en ligne | Sonde HTTP externe (par exemple UptimeRobot) | `https://app.<domaine>/healthz`, mot-clé `UP`, alerte e-mail et application mobile |
| Sauvegardes qui ne tournent plus | Heartbeat (par exemple healthchecks.io) | Période 1 jour, tolérance 3 h ; URL dans `BACKUP_HEARTBEAT_URL` de `backup.env` |
| Certificat TLS | La sonde HTTP (échec si le certificat expire) | — |

`/healthz` renvoie 200 `{"status":"UP"}` quand l'API répond **et** que la base est joignable, 503 sinon (vérifié en
arrêtant la base). Il ne renvoie aucun détail. `backup.sh` pingue l'URL de heartbeat après chaque sauvegarde réussie
et `<url>/fail` en cas d'échec (vérifié, stockage coupé).

## 8. Application mobile

Construire l'application avec `EXPO_PUBLIC_API_URL=https://app.<domaine>` (voir mobile/README.md).

## Variante : Oracle Cloud (Ampere A1)

Même procédure, avec ces différences : forme `VM.Standard.A1.Flex` sous Ubuntu 24.04 aarch64, IP publique en
**Reserved**, ports 80/443 ouverts dans la *Security List* du VCN, utilisateur `ubuntu`. Les images Ubuntu d'Oracle
contiennent des règles iptables restrictives : `setup-server.sh` les détecte et ouvre 80/443 avant le REJECT au lieu
d'utiliser ufw. Le stockage objet Oracle est compatible S3 (voir `backup.env.example`).

## Variante : un PC exposé par Tailscale Funnel (sans serveur ni domaine)

**Ce n'est pas un hébergement de service** : le site n'est en ligne que quand le PC est allumé, Docker démarré et
Tailscale connecté (coupure de 58 min constatée le 10/12/2026, V3_OPERATIONAL_READINESS.md §1). Funnel termine le TLS
sur `https://<machine>.<tailnet>.ts.net` et transmet à Caddy en HTTP sur `127.0.0.1:8088`
(`docker-compose.funnel.yml`, `Caddyfile.funnel`) ; aucun port n'est ouvert sur la box.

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

Haute disponibilité, réplique PostgreSQL, clés de chiffrement hors du serveur (OpenBao/KMS, ADR-0022), centralisation
des journaux, routage des alertes Prometheus (OBSERVABILITY.md), copie des sauvegardes chez un second fournisseur.
