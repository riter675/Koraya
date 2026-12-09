# Guide d'installation — KORAYA (local)

Ce guide installe KORAYA sur une machine de développement : base PostgreSQL, serveur de mails de test (Mailpit),
API (backend) et application web (frontend). Tout tourne en local, avec des données fictives. Ce n'est **pas** un
guide de mise en production.

## 1. Prérequis

| Outil | Version | Vérifier |
|---|---|---|
| Git | récent | `git --version` |
| Docker Desktop (Windows / macOS) ou Docker Engine + Compose (Linux) | Compose v2 | `docker compose version` |
| JDK | **21** (par ex. Eclipse Temurin 21) | `java -version` |
| Node.js | **20.9 ou plus** (22 LTS conseillé) | `node -v` |

Docker doit être **démarré** avant de continuer. Ports utilisés en local : 3000 (web), 8080 (API), 5432
(PostgreSQL), 8025 et 1025 (Mailpit).

## 2. Récupérer le code

```powershell
git clone https://github.com/riter675/Koraya.git
cd Koraya
```

## 3. Configurer le backend

Copier le modèle de configuration :

```powershell
Copy-Item .env.example .env        # macOS / Linux : cp .env.example .env
```

Générer une clé de chiffrement (32 octets aléatoires, en base64) :

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Puis ouvrir `.env` et remplacer :

| Variable | Valeur |
|---|---|
| `POSTGRES_PASSWORD` | un mot de passe local de votre choix |
| `DB_PASSWORD` | le **même** mot de passe |
| `DB_RUNTIME_PASSWORD` | une **autre** valeur générée par la même commande (mot de passe du compte restreint utilisé par l'API) |
| `CRYPTO_KEY_K1` | la clé générée ci-dessus |

Ne commitez jamais `.env` (il est ignoré par Git). Si vous perdez `CRYPTO_KEY_K1`, les champs chiffrés déjà
enregistrés deviennent illisibles.

## 4. Construire et démarrer le backend

Le conteneur de l'API embarque un fichier `.jar` construit au préalable :

```powershell
.\gradlew.bat bootJar              # macOS / Linux : ./gradlew bootJar
docker compose up -d --build
```

Vérifier :

```powershell
docker compose ps -a               # postgres, mailpit et app "running" ; db-roles "exited (0)"
curl http://localhost:8080/actuator/health
```

La réponse attendue contient `"status":"UP"`. Le schéma de base de données est créé automatiquement au démarrage
(Flyway). Le premier démarrage peut prendre une minute.

## 5. Configurer et démarrer le frontend

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local  # macOS / Linux : cp .env.example .env.local
```

Générer un secret de session :

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Dans `frontend/.env.local`, remplacer `KORAYA_SESSION_SECRET` par cette valeur. Les autres valeurs par défaut
conviennent pour un usage local. Puis :

```powershell
npm run dev
```

Ouvrir http://localhost:3000.

## 6. Premier compte

1. Sur http://localhost:3000/register, créez un compte (une adresse fictive comme `vous@example.test` suffit).
2. Aucun e-mail réel n'est envoyé : ouvrez **Mailpit** sur http://localhost:8025 et cliquez le lien de
   vérification. Les invitations et les réinitialisations de mot de passe arrivent aussi là.
3. Connectez-vous, créez une organisation, ajoutez une source (banque ou mobile money) et importez un relevé
   CSV ou XLSX.

### Option : organisation de démonstration

Pour obtenir directement des données fictives (relevés importés, budget, dépense en attente), avec le serveur web
lancé (`npm run dev`) :

```powershell
npm run seed:demo > $env:TEMP\koraya-demo.json    # macOS / Linux : npm run seed:demo > /tmp/koraya-demo.json
```

Le fichier contient les identifiants des deux comptes de test créés (propriétaire et responsable financier).
Gardez-le **hors du dépôt**.

## 7. Vérifier l'installation (optionnel)

Backend (depuis la racine, Docker requis) :

```powershell
.\gradlew.bat test
```

Frontend (depuis `frontend/`) :

```powershell
npm run check                      # lint + typage + tests unitaires
npm run test:bff                   # intégration avec l'API (serveur web lancé sur :3000)
npm run build; npm run e2e         # parcours complets + accessibilité ; utilise Google Chrome installé
```

## 8. Arrêter, redémarrer, réinitialiser

```powershell
docker compose stop                # arrête sans perdre les données
docker compose up -d               # redémarre
```

Après une modification du code backend, reconstruire : `.\gradlew.bat bootJar` puis `docker compose up -d --build`.

Pour **effacer toutes les données locales** (base et mails), irréversible :

```powershell
docker compose down -v
```

## 9. Problèmes fréquents

| Symptôme | Cause probable | Solution |
|---|---|---|
| `set POSTGRES_PASSWORD in .env` ou `set DB_RUNTIME_PASSWORD in .env` | `.env` absent ou incomplet | Refaire l'étape 3 |
| L'API s'arrête avec « is not least-privilege » / « owns … table(s) » | L'API se connecte avec le compte propriétaire | Laisser Compose utiliser `fincore_runtime` (service `db-roles`) |
| `port is already allocated` | Un autre service utilise 5432, 8080 ou 3000 | Arrêter ce service (ou un ancien PostgreSQL local) |
| `COPY failed: ... fintech-core.jar` | Le jar n'a pas été construit | `.\gradlew.bat bootJar` avant `docker compose up --build` |
| `Unsupported class file major version` ou erreur de toolchain | JDK autre que 21 | Installer le JDK 21 et le mettre dans `JAVA_HOME` |
| « Requête refusée par mesure de sécurité » à la connexion | `KORAYA_PUBLIC_ORIGIN` ne correspond pas à l'adresse ouverte | Utiliser exactement http://localhost:3000, ou ajuster la variable |
| Pas d'e-mail de vérification | Les mails vont dans Mailpit | http://localhost:8025 |
| L'API répond `503` à l'import | Antivirus activé sans ClamAV démarré | Laisser `CLAMAV_ENABLED=false`, ou `docker compose --profile scan up -d` |

## Pour aller plus loin

- Exploitation et variables d'environnement : `docs/operations/runbook.md`
- Frontend (architecture, sécurité, tests) : `docs/frontend/` et `frontend/README.md`
- Contrat d'API : `docs/api/openapi.yaml`
