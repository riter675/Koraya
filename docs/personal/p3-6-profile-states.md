# KORAYA Personnel — lot P3.6 : Profil et états

Statut : **développé et testé localement** le 14 décembre 2026, sur `feature/personal-web`, en commit local. Rien n'est
poussé, fusionné ni déployé. Ce lot reste **à valider** par le porteur du projet.

Le lot suit la ligne P3.6 de `p3-scope.md` : le profil (sécurité, thème, export, fermeture du compte, sur les
endpoints existants), la carte KORAYA Entreprise, et les états premier jour, chargement, hors ligne, conflit
`If-Match` et erreurs. Le backend n'est pas modifié.

## Ce qui a été construit

### Profil (`/app/personnel/profil`)

Il remplace l'écran provisoire de P3.0, qui ne proposait que le thème.

| Bloc | Endpoint (existant) | Ce que l'écran fait |
|---|---|---|
| Identité | session (`/bff/auth/session`) | initiales, nom, adresse masquée (`a•••@domaine`), « espace personnel » |
| KORAYA Entreprise | — | carte vers `/app` : « Vous gérez une activité ? », séparé de cet espace |
| Double authentification | `/auth/mfa/totp/enroll`, `/activate`, `/disable`, `/auth/mfa/recovery-codes` | état ; activation (code QR dessiné dans la page, clé masquée jusqu'à demande), codes de récupération ; nouveaux codes ; désactivation (mot de passe + code) |
| Sessions et appareils | `GET /auth/sessions`, `DELETE /auth/sessions/{id}` | liste ; « Cet appareil » ne se ferme pas d'ici ; les autres se ferment |
| Mot de passe | `POST /auth/password/change` | ancien et nouveau ; le minimum (12) vient de la même constante que l'Entreprise ; le backend refuse un mot de passe courant |
| Thème | cookie par appareil (P3.0) | Clair / Sombre / Auto ; le serveur lit le cookie et le passe à l'écran |
| Exporter mes données | `GET /me/data-export` | le fichier JSON du backend, espace personnel compris ; erreur affichée avec « Réessayer » |
| Fermer mon compte | `POST /me/close` | mot de passe, code si la double authentification est active, phrase « FERMER MON COMPTE » ; conséquences dites avant |

Chaque flux s'ouvre dans une feuille du bas, celle de P3.3. Chaque refus vient du backend et s'affiche en français :
mauvais mot de passe, code faux, mot de passe trop faible, dernier propriétaire d'une entreprise.

### États

- **Premier jour.** L'arrivée (P3.1) couvre l'espace sans compte. Nouveau : un compte existe mais aucune opération
  n'est notée. « Récemment » affiche alors « Votre première opération apparaîtra ici » avec ce qu'il faut toucher.
- **Chargement.** Les squelettes restent invisibles les 300 premières millisecondes, comme avant. Nouveau : au-delà de
  3 s, une phrase dit ce qui charge (« Chargement de vos comptes… »). Elle est aussi annoncée aux lecteurs d'écran. Le
  composant `Loading` est utilisé sur les six chargements d'écran : accueil, comptes, compte, historique, opération,
  analyse.
- **Hors ligne.** Une bannière apparaît tant que l'appareil est hors ligne, et disparaît au retour du réseau. Elle dit
  que les chiffres affichés sont ceux de la dernière connexion et que rien ne peut être enregistré.
- **Conflit `If-Match`.** Le backend refuse une modification faite sur une version périmée. L'écran le dit
  (« Cette opération a changé ailleurs ») et garde la saisie. La page relit la version enregistrée et l'affiche
  au-dessus. Le nouvel essai part avec la nouvelle version.
- **Erreurs.** Le bandeau d'erreur montre maintenant aussi la raison du backend pour un refus 400 dont le code est
  connu (mot de passe ou code faux). Avant, seuls les 409 et 422 l'étaient.

## Correction transverse : aucune file d'attente hors ligne

Par défaut, TanStack Query met en pause une mutation lancée hors ligne et l'envoie seul au retour du réseau. C'était le
cas des écritures Personnel. Elles formaient donc une file d'attente hors ligne implicite, que P1 n'offre pas et que
`p3-scope.md` exclut.

Toutes les écritures Personnel (11 dans `data.ts`, plus l'arrivée, l'ajout de compte et la déclaration de solde) sont
maintenant envoyées tout de suite (`SEND_NOW = { networkMode: "always" }`). Hors ligne, elles échouent tout de suite :
« Pas de connexion au serveur », rien n'est envoyé plus tard. La saisie reste, et la même clé d'idempotence protège le
nouvel essai. KORAYA Entreprise n'est pas touchée : seules les mutations Personnel portent ce réglage.

## Exigences tenues

1. **Backend seule source des chiffres.** Le profil n'affiche aucun montant. Les états n'en calculent aucun : hors
   ligne, ce sont les derniers chiffres reçus ; en conflit, la version enregistrée relue.
2. **Montants exacts** : aucun code monétaire n'est modifié. Les tests au-delà de 2⁵³ restent verts.
3. **Isolation Personnel/Entreprise.** Tout est sous `/app/personnel` et `[data-space="personal"]`. Le profil lit les
   mêmes endpoints de compte que la page Entreprise « Mon compte », qui n'est pas modifiée. La carte Entreprise est un
   simple lien vers `/app` et n'affiche aucune donnée d'entreprise.
4. **Backend inchangé** : aucune règle métier ni aucun fichier backend modifié.
5. **Tests existants** : tous verts (voir plus bas).
6. **Finitions reportées** : voir « Limites connues ».

## Décisions prises dans le lot

1. **Sécurité refaite dans le Personnel**, sans renvoyer vers « Mon compte » de l'Entreprise. Pour une personne sans
   entreprise, le bouton « Retour à l'espace » de cette page mène à la création d'une organisation. Les endpoints et
   les règles restent les mêmes.
2. **Pas de photo sur la carte Entreprise.** La maquette P2 en montrait une (« équipe »), mais aucune photo
   correspondante n'est dans le lot optimisé de P3 : je n'en ai ni générée ni ajoutée. Une icône la remplace.
3. **Adresse masquée** sur le profil, qui peut se lire par-dessus l'épaule. Le domaine reste visible, pour distinguer
   deux comptes.
4. **Pas de « Comparer » séparé en cas de conflit** : la version enregistrée est affichée au-dessus du formulaire, qui
   garde la saisie. La comparaison se fait sur la même page, sans écran de plus.
5. **Notifications non ajoutées.** La maquette avait une ligne « Notifications · cet appareil » ; les préférences de
   notification sont hors P1 (`p2-design-direction.md`).

## Tests exécutés (14 décembre 2026)

| Commande | Résultat |
|---|---|
| `npm run check` | 0 erreur (2 avertissements préexistants), **Vitest 196/196** sur 27 fichiers (179 avant le lot) |
| `npm run build` | OK |
| `npx playwright test` (suite complète, Entreprise comprise) | **39/39** en 4,8 min (36 avant le lot) |
| Tests backend | non relancés : aucun fichier du backend n'est modifié |

Nouveaux tests ou tests modifiés :
- `profile.test.ts` (4) : initiales ; adresse masquée ; phrase de fermeture ; codes (espaces retirés, tiret gardé).
- `components/personal/States.test.tsx` (5) :
  - phrase de chargement après 3 s exactement ;
  - bannière hors ligne qui apparaît et disparaît ;
  - libellé du conflit ;
  - raison du backend pour un 400 connu ;
  - « Pas de connexion au serveur ».
- `data.test.tsx` (+1) : hors ligne, une écriture part et échoue tout de suite, et rien n'est rejoué au retour du
  réseau. Un test de mutation (`SEND_NOW` vidé) le fait bien échouer.
- `OperationDetail.test.tsx` : le test de conflit est renforcé. Saisie gardée, version enregistrée affichée,
  `If-Match: 3` puis `If-Match: 4`.
- `screens/Profile.test.tsx` (7) :
  - identité masquée et lien Entreprise ;
  - fermer une autre session (jamais la sienne) ;
  - mot de passe refusé puis changé ;
  - activation de la double authentification (QR, clé masquée, codes) ;
  - export en échec puis réessayé ;
  - thème ;
  - fermeture : refusée par le backend (LAST_OWNER), puis faite.
- e2e `personal.spec.ts`, sur des comptes fictifs :
  - **Profil**, sur le registre partagé, en lecture seule :
    - adresse masquée et absente de la page ;
    - lien Entreprise ;
    - axe clair et sombre, avec les feuilles ouvertes ;
    - aucun débordement à 360, 393 et 412 px ;
    - export JSON réel contenant l'espace personnel ;
    - thème gardé après rechargement.
  - **Hors ligne**, avec `setOffline` de Playwright :
    - bannière et axe ;
    - dépense refusée tout de suite, saisie gardée ;
    - réseau revenu : solde inchangé (18 500 FCFA) et aucune opération créée.
  - **Conflit puis fermeture**, sur une personne créée pour l'occasion :
    - un second appareil modifie la même opération ;
    - le premier est refusé par le backend (`If-Match`), garde sa saisie, voit la nouvelle version, puis enregistre ;
    - fermeture du compte refusée sans la phrase exacte, puis faite ;
    - la personne ne peut plus se connecter.

## Limites connues (à reprendre en finition, P3.7)

- **Reportées de P3.4 et P3.5.**
  - Pagination par décalage de l'historique.
  - Non vérifiés : un vrai téléphone, VoiceOver ou TalkBack, le texte à 200 % et une vraie panne du backend.
  - UX-1 : très longs montants à 360 px.
  - Cases du calendrier d'environ 40 px.
  - Pas d'infobulle sur les barres des six mois.
- **Hors ligne.** La bannière suit `navigator.onLine`. Un réseau présent mais sans accès au serveur n'est pas « hors
  ligne » pour le navigateur : c'est alors le bandeau « Pas de connexion au serveur » de l'action qui le dit.
- **Sessions.** La liste montre l'appareil et les dates, pas l'adresse IP, contrairement à la page Entreprise : une
  donnée de moins à l'écran. À confirmer.
- **Fermeture.** Après fermeture, l'écran mène à `/?account=closed`, comme l'Entreprise. Cette page n'affiche pas de
  message dédié : c'est un comportement existant, non modifié ici.
- **Double authentification** testée en unitaire et en e2e jusqu'à l'ouverture de la feuille seulement. Un vrai code
  TOTP n'est pas généré en e2e : il faudrait la clé côté test, ce qui ne serait pas un test du parcours réel.
- **Bouton de fermeture désactivé en mode sombre** : peu contrasté, ce que WCAG admet pour un contrôle inactif. À
  revoir en finition.
