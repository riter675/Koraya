# KORAYA Personnel — à reprendre en phase de finition UX

Points relevés pendant le développement et volontairement laissés pour la phase de finition (P3.7, ou la phase de
raffinement UX qui la suivra). Chaque entrée dit ce qui a été vu, où, et pourquoi ce n'est pas corrigé tout de suite.
Rien ici n'est un défaut de calcul : les montants affichés sont exacts.

## UX-1. Coupure des très longs montants sur mobile

- **Relevé** le 14 décembre 2026 pendant la revue de `53245c4`, et accepté par le porteur du projet avec la consigne
  de le reprendre en phase UX, sans interrompre P3.4.
- **Constat.** À 360 px, un montant au-delà d'environ 10¹⁶ FCFA (17 chiffres et plus) passe à la ligne au milieu d'un
  groupe de chiffres. Sur la page d'un compte, on voit par exemple « 18 014 398 509 48 / 1 983 FCFA », ou « F / CFA ».
  Preuve : `large-account-360.png`, dans le dossier de revue hors dépôt.
- **Cause.** `overflow-wrap: anywhere` sur les `dd` de `.ps-row` (dans `personal.css`). Cette règle a été ajoutée dans
  `53245c4` pour supprimer un débordement horizontal de 29 px. Elle garantit que rien ne déborde, mais elle coupe
  n'importe où.
- **Pistes à évaluer** (ce sont des choix de design, à valider) :
  - couper seulement entre les groupes de milliers (`<wbr>` après chaque espace fine insécable, ou rendre ces espaces
    sécables à cet endroit) ;
  - garder l'unité « FCFA » collée au dernier groupe ;
  - réduire le corps des chiffres au-delà d'un certain nombre (avec `clamp()`) plutôt que de couper ;
  - passer la ligne `dt` / `dd` en pile (libellé au-dessus, montant en dessous) quand elle ne tient plus.
- **À vérifier ensuite** : 360, 393 et 412 px, texte à 200 %, clair et sombre, lecteur d'écran (le montant doit être
  lu d'un seul tenant), et absence de débordement (le test e2e « amounts beyond 2^53 − 1 » le vérifie déjà).
- **État au 15 décembre 2026 (P3.7)** : partiellement réglé. Une ligne libellé / montant passe désormais le montant
  entier à la ligne suivante au lieu de le couper (360 px : 26 caractères tiennent). Ne reste que la coupure de dernier
  recours, pour un montant plus large que la colonne. Détail : `p3-7-finishing.md`.
