# Patrimoine · Stabilisation

Base et production vérifiées à 2a317c5. Point de restauration local `restauration-2a317c5`.
Travail sur `stabilisation-2a317c5`. Aucun schéma de production ni migration existante dans le dépôt.

## 1. Référence

Test du parcours de connexion à travers le SDK Supabase et une interception HTTP locale sans injection dans D. Ancien chargement de 14 lectures, dont 3 sondes et la table indicators non nécessaire aux indicateurs dérivés. Délais injectés par lecture de 50 / 250 / 800 ms. Premier total rendu dans le DOM à 390 / 888 / 2543 ms, fin à 508 / 1154 / 3364 ms. Un refus de lecture d’indicators empêche le total de s’afficher. Sans Chart.js, trois erreurs ReferenceError et absence de score. Le temps réel de cinq minutes reste inexpliqué. Le service worker traite les notifications sans cache HTTP des données.

## 2. Chargement

Dix sources indépendantes, paginées et filtrées par utilisateur, relance ciblée et abandon à la déconnexion. Lecture des colonnes optionnelles dans les résultats, repli sur erreur de colonne lors de la saisie. Les rattachements sont dérivés en mémoire sans écriture de réparation au démarrage. Les préférences et la série du score restent secondaires. Le test à 800 ms par lecture donne un total à 1049 ms et le chargement à 1562 ms. Le cas Chart.js indisponible reste à résoudre en phase 3.

## 3. Graphiques

Chart.js 4.4.1 et Supabase JS 2.121.0 sont distribués avec les licences MIT, octets comparés aux versions servies avant intervention. La mise à jour réutilise les instances. Les vues de repli sont locales à chaque canevas. En bloquant la bibliothèque, le test obtient le total, le score, aucun tracé et aucune exception de page. La répartition Analyse utilise également les catégories personnalisées.
