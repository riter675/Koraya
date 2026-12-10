# Option A : ce que vous avez à faire (hébergement en Europe)

Décision du 10/12/2026 : **option A**, un serveur virtuel en Europe, **avec des données fictives uniquement** tant que
l'avis juridique sur la localisation n'est pas rendu (V3_OPERATIONAL_READINESS.md §3).

Chaque étape ci-dessous est une inscription, une acceptation de conditions ou un paiement : vous seul pouvez la faire.
La procédure technique complète est dans `docs/operations/DEPLOY_SINGLE_HOST.md`.

## 1. Comptes à créer

| # | Service | Pourquoi | Offre | Coût indicatif (à confirmer sur le site) |
|---|---|---|---|---|
| 1 | **Hetzner Cloud** | Le serveur | CAX21 (Arm, 8 Go), Ubuntu 24.04, UE | ~10,49 €/mois HT |
| 2 | **Registraire de domaine** (au choix) | Adresse propre, e-mails | Un domaine `.com` ou équivalent | ~10 à 15 €/an |
| 3 | **Backblaze B2** | Sauvegardes hors du serveur | Bucket privé avec Object Lock | ~6,95 $/To/mois, quelques centimes pour nos volumes |
| 4 | **Brevo** | Envoi des e-mails | Gratuit jusqu'à 300 e-mails/jour | 0 € au départ |
| 5 | **UptimeRobot** | Alerte si le site tombe | Gratuit, contrôle toutes les 5 min | 0 € |
| 6 | **healthchecks.io** | Alerte si les sauvegardes s'arrêtent | Gratuit (usage « hobby » : vérifier les conditions) | 0 € |

**Total : environ 15 à 25 € par mois.** Activez la double authentification sur chacun de ces comptes : ils donnent
accès au serveur, aux sauvegardes ou à l'envoi d'e-mails au nom de KORAYA.

## 2. Réglages à faire lors de la création

- **Hetzner** : projet `koraya` ; votre clé SSH publique ; un pare-feu n'ouvrant que 22, 80 et 443 ; serveur
  CAX21 Ubuntu 24.04 en UE (DEPLOY_SINGLE_HOST.md §1).
- **Domaine** : un enregistrement `A` vers l'IP du serveur (§2).
- **B2** : bucket privé, Object Lock activé avec rétention par défaut de 7 jours ; une clé d'application limitée à ce
  bucket (§6).
- **Brevo** : ajouter le domaine et créer chez le registraire les enregistrements qu'il affiche ; DMARC en
  `p=none` ; une clé SMTP (§5).
- **UptimeRobot** : moniteur HTTP(S) sur `https://app.<domaine>/healthz` avec le mot-clé `UP` (§7).
- **healthchecks.io** : un contrôle, période 1 jour, tolérance 3 heures (§7).

## 3. Les secrets ne passent pas par la conversation

Ne collez **aucun** mot de passe, clé ou jeton dans la conversation. Ils vont directement dans les fichiers `.env`
et `backup.env` **sur le serveur**, et une copie dans votre gestionnaire de mots de passe.

Pour la suite, deux possibilités :
1. **Vous déroulez la procédure** DEPLOY_SINGLE_HOST.md vous-même. Je reste disponible pour chaque étape.
2. **Je déploie depuis ce PC** : ajoutez la clé SSH publique de ce PC au serveur, puis donnez-moi uniquement
   l'adresse IP et le nom de domaine. Vous déposez vous-même les secrets des services externes (SMTP, B2,
   heartbeat) dans les fichiers du serveur ; je n'ai pas besoin de les voir.

## 4. Ce que je vérifierai et prouverai ensuite

| Preuve | Comment |
|---|---|
| Site en ligne avec le PC éteint | `https://app.<domaine>` et `/healthz` répondent |
| E-mail réel reçu | Vérification d'un compte sur une boîte externe, avec `dkim=pass` et `dmarc=pass` |
| Sauvegarde dans B2 | `./backup.sh info` avec la complète datée |
| Restauration réelle | `./restore-test.sh` contre B2 : comptages identiques et durée |
| Alertes | Coupure simulée → alerte reçue sur votre téléphone ; sauvegarde en échec → alerte heartbeat |

## 5. Ensuite, sur l'ancien hébergement (PC)

Une fois le serveur validé : arrêter Tailscale Funnel (`tailscale funnel --https=443 off`) et la pile `koraya` sur le
PC. La base de production actuelle ne contient que 3 comptes de test et aucune organisation : rien à migrer, le
serveur démarre avec une base neuve et de nouveaux secrets.
