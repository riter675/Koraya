# Maquettes P2 — sources

Sources des artboards du canevas « KORAYA Personnel — direction UX/UI (P2) » (https://claude.ai/artifact/6Ahp1H3VkHMa86DKzwYdQB).
Maquettes seulement : aucun code d'interface de l'application.

- `artboards/` : les fichiers `.dc.html` publiés et `canvas.json` (disposition, pages). La photo y est référencée par son
  URL d'asset du canevas ; l'original est `frontend/public/photos/commercante-800.webp`.
- `gen.py` : première piste (v1, archivée). `gen2.py` : explorations A, B, C et composants partagés.
  `gen3.py` : proposition « Modules vivants » (clair et sombre). `gen4.py` : recommandation, design system, états, mouvement.
- Régénérer : `python gen2.py && python gen3.py && python gen4.py` (écrivent dans `./project/`).
- `shoot.mjs` : rendus Playwright 390 × 844 utilisés pour la revue critique.

Données fictives uniquement.
