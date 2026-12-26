# Fluidité et sessions

## 0 · Point de départ

Branche locale `fluidite-sessions-4d82b41`, point de retour `restauration-4d82b41`. Au départ, HEAD, main distant et Pages correspondent à 4d82b41, avec index.html identique. Aucune modification locale préalable.

Sur trois connexions Chromium à 1366 × 768 avec le SDK et des réponses HTTP isolées, l’entrée CSS de la page active se termine derrière l’accueil. Les autres pages conservent leur animation dans ce scénario. Pas de preuve d’abonnement Supabase en double. Six instances après chargement, zéro après déconnexion, mais le sous-onglet Objectifs persiste. Les rendus différés de 40 ms donnent des largeurs non nulles après 58 à 76 ms sur les graphiques visibles testés. Le graphique d’objectifs finit à y=929, le résultat à 1007.

Points de contrôle dans index.html (authentification, rendu, navigation et simulation), desktop-auth.js (accueil), loading.js (lectures progressives), plots.js (Chart.js), workspace.js et CSS associés (viewport et mouvement).
