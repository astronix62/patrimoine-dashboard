# Patrimoine · Stabilisation

Base et production vérifiées à 2a317c5. Point de restauration local `restauration-2a317c5`.
Travail sur `stabilisation-2a317c5`. Aucun schéma de production ni migration existante dans le dépôt.

## 1. Référence

Test du parcours de connexion à travers le SDK Supabase et une interception HTTP locale sans injection dans D. Ancien chargement de 14 lectures, dont 3 sondes et la table indicators non nécessaire aux indicateurs dérivés. Délais injectés par lecture de 50 / 250 / 800 ms. Premier total rendu dans le DOM à 390 / 888 / 2543 ms, fin à 508 / 1154 / 3364 ms. Un refus de lecture d’indicators empêche le total de s’afficher. Sans Chart.js, trois erreurs ReferenceError et absence de score. Le temps réel de cinq minutes reste inexpliqué. Le service worker traite les notifications sans cache HTTP des données.
