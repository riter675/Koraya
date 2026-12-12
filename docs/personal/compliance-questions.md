# KORAYA Personnel — questions juridiques et de conformité à valider

Statut : **liste de questions, pas un avis juridique.** Les textes cités sont ceux que l'équipe pense applicables. Aucun n'a été vérifié contre sa version officielle en vigueur pour ce document. Chaque point est à confirmer par un juriste habilité au Togo avant toute ouverture.

Règle en vigueur jusqu'à validation :
- tests avec données fictives ou explicitement consenties uniquement ;
- aucune ouverture commerciale ;
- aucune donnée réelle de client.

## 1. Qualification du service

1. KORAYA Personnel enregistre et organise des informations financières déclarées ou importées par la personne. Il n'exécute aucun paiement, ne détient aucun fonds et n'émet aucune monnaie électronique. Cette qualification d'outil de gestion, hors service de paiement, est-elle confirmée au regard de la réglementation UEMOA/BCEAO sur les services de paiement et la monnaie électronique ?
2. Le mot « virement » dans l'interface désigne un mouvement que la personne enregistre, pas un ordre exécuté. Faut-il un libellé différent pour éviter toute confusion avec un service de paiement ?
3. Une connexion future à des comptes bancaires ou mobile money (agrégation par API) changerait-elle la qualification ? Exigerait-elle un agrément ou un partenariat ?

## 2. Protection des données personnelles (Togo)

4. Texte applicable : la loi togolaise relative à la protection des données à caractère personnel (loi n° 2019-014 du 29 octobre 2019, à confirmer). Autorité : l'IPDCP (à confirmer). Quelles formalités s'imposent avant le traitement : déclaration, autorisation, désignation d'un délégué ?
5. Les données financières personnelles sont-elles des données sensibles ou à régime renforcé ? Si oui, quelle base légale retenir : consentement explicite ou exécution du contrat ?
6. Durées de conservation :
   - Le produit efface l'espace personnel à la fermeture du compte. Le journal d'audit est conservé, avec un auteur anonymisé.
   - Cette conservation du journal est-elle conforme ?
   - Quelle durée maximale de conservation fixer pour ce journal ?
7. Droits des personnes :
   - L'export couvre les comptes, opérations, virements et soldes déclarés.
   - La fermeture du compte vaut effacement.
   - Ces mécanismes suffisent-ils pour les droits d'accès, de rectification, d'effacement et de portabilité ?
   - Faut-il un délai de réponse formalisé ?
8. Information des personnes : quelles mentions la politique de confidentialité doit-elle contenir ? Le texte actuel est rédigé pour KORAYA Entreprise.

## 3. Transferts internationaux et hébergement

9. L'hébergement actuel est un poste personnel exposé via Tailscale Funnel. Le relais Tailscale est situé hors du Togo. Le trafic chiffré qui transite par ce relais constitue-t-il un transfert international au sens de la loi ?
10. Un hébergement cloud hors du Togo (UE, par exemple) est envisagé. Quelles conditions s'appliquent : pays « adéquat », garanties contractuelles, autorisation préalable de l'autorité ?
11. Les sous-traitants techniques devront être listés avec leur pays dans le registre des traitements :
    - envoi d'e-mails (Gmail aujourd'hui, environ 500 e-mails/jour) ;
    - notifications push (Expo / Apple / Google) ;
    - antivirus des fichiers importés.

## 4. Sécurité et infrastructure (préalables techniques à l'ouverture)

12. L'hébergement sur un PC personnel n'est pas acceptable pour des données réelles. Il faut :
    - un serveur dédié ;
    - des sauvegardes chiffrées et testées ;
    - une supervision ;
    - un plan de reprise.
13. Un audit de sécurité indépendant (test d'intrusion) doit précéder l'ouverture. Il doit porter notamment sur l'isolation des espaces personnels. Les tests automatisés qui la couvrent sont `PersonalSpaceIT` et `TenantIsolationIT`.
14. Notification des violations : vers quelle autorité, dans quel délai, et faut-il informer les personnes concernées ?

## 5. Produit

15. Des testeurs fourniront leurs propres relevés (données consenties). Il faut pour cela :
    - un formulaire de consentement écrit, précisant la finalité, la durée et la suppression en fin de test ;
    - un registre des testeurs.
16. Les formats de relevés Mixx by Yas et Flooz sont inconnus. Faut-il l'accord des opérateurs pour lire leurs exports ?
