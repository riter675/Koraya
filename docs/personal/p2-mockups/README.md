# Maquettes P2 — sources

Sources des artboards du canevas « KORAYA Personnel — direction UX/UI (P2) » (https://claude.ai/artifact/6Ahp1H3VkHMa86DKzwYdQB).
Maquettes seulement : aucun code d'interface de l'application. Données fictives uniquement.

- `artboards/` : les fichiers `.dc.html` publiés et `canvas.json`. Les photos et captures sont référencées par leur URL
  d'asset du canevas ; les originaux des photos sont dans `frontend/public/photos/` (convertis en WebP 1200 px pour le canevas).
- `ledger.py` : le registre fictif unique (1–13 décembre 2026 et mois précédents), avec assertions. Tous les montants en viennent.
- `gen5.py` (+ `gen6_part.py`) : direction consolidée « Récit modulaire » — prototypes X-*, mouvement, direction,
  plateformes, profil, états. `gen2.py` : explorations A, B, C (chiffres tirés du registre). `gen3.py` / `gen4.py` :
  « Modules vivants » et recommandation v2 (archivés). `gen.py` : v1 (archivée).
- Régénérer : `mkdir project && python ledger.py && python gen2.py && python gen3.py && python gen4.py && python gen5.py`.
- Vérifier hors canevas : `harness/run.html` est un mini moteur local (React 19 depuis `frontend/node_modules`, à copier dans
  `harness/vendor/` : `react`, `react-dom`, `react-dom/client`, `scheduler`, builds de développement CJS). Servir le dossier en
  `http://localhost:4600/`, puis lancer `check.mjs` (rendu, erreurs, débordements, captures) et `interact.mjs` (31 contrôles
  d'interaction) depuis `frontend/` où Playwright est installé. Ce moteur imite le format du canevas : il ne le remplace pas.
